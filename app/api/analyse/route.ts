import OpenAI from "openai";
import { NextRequest } from "next/server";
import { saveAnalysis } from "@/lib/db";

const openai = new OpenAI();

// Instruct the model to fire ALL assess_clause_risk calls in parallel in one response,
// then submit_report in the next. This keeps round trips to 2 regardless of clause count.
const SYSTEM_PROMPT = `You are a legal risk analysis agent. Work in exactly two steps:

STEP 1 — In your FIRST response, call extract_clauses once AND call assess_clause_risk for EVERY clause simultaneously (all in the same response, in parallel).
STEP 2 — In your SECOND response, call submit_report with the final score, summary, and all flags.

Never assess clauses one at a time across multiple rounds. Always fire all assess_clause_risk calls together.`;

const TOOLS: OpenAI.Chat.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "extract_clauses",
      description: "Identify all potentially harmful clauses. Call once alongside all assess_clause_risk calls.",
      parameters: {
        type: "object",
        properties: {
          clauses: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "number" },
                section: { type: "string" },
                text: { type: "string" },
              },
              required: ["id", "section", "text"],
            },
          },
        },
        required: ["clauses"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "assess_clause_risk",
      description: "Assess one clause. Fire all calls for all clauses in parallel in the same response as extract_clauses.",
      parameters: {
        type: "object",
        properties: {
          clause_id: { type: "number" },
          risk: { type: "string", enum: ["high", "medium", "low"] },
          plain: { type: "string", description: "One sentence a 12-year-old would understand" },
          quote: { type: "string", description: "Exact original clause text, max 20 words" },
        },
        required: ["clause_id", "risk", "plain", "quote"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "submit_report",
      description: "Submit the final report. Call this in the second response after all clauses are assessed.",
      parameters: {
        type: "object",
        properties: {
          score: { type: "number", description: "Overall risk 1–10" },
          summary: { type: "string", description: "One sentence about the overall document" },
          flags: {
            type: "array",
            items: {
              type: "object",
              properties: {
                risk: { type: "string", enum: ["high", "medium", "low"] },
                plain: { type: "string" },
                clause: { type: "string" },
              },
              required: ["risk", "plain", "clause"],
            },
          },
        },
        required: ["score", "summary", "flags"],
      },
    },
  },
];

type ToolCallAccumulator = { id: string; name: string; args: string };

export async function OPTIONS() {
  return new Response(null, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}

export async function POST(req: NextRequest) {
  const { document } = await req.json();

  if (!document || typeof document !== "string" || document.trim().length < 50) {
    return new Response(
      JSON.stringify({ error: "Paste at least 50 characters of document text." }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  const encoder = new TextEncoder();
  const xform = new TransformStream<Uint8Array, Uint8Array>();
  const writer = xform.writable.getWriter();

  const send = (data: object) =>
    writer.write(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));

  (async () => {
    try {
      const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: document },
      ];

      // Max 3 rounds — in practice it should always finish in 2.
      for (let round = 0; round < 3; round++) {
        const streamResponse = await openai.chat.completions.create({
          model: "gpt-4o-mini",
          messages,
          tools: TOOLS,
          tool_choice: "auto",
          parallel_tool_calls: true,
          stream: true,
        });

        // Accumulate streaming tool call deltas by index
        const acc = new Map<number, ToolCallAccumulator>();
        let finishReason = "";

        for await (const chunk of streamResponse) {
          const choice = chunk.choices[0];
          if (!choice) continue;
          if (choice.finish_reason) finishReason = choice.finish_reason;

          for (const tcDelta of choice.delta.tool_calls ?? []) {
            if (!acc.has(tcDelta.index)) {
              acc.set(tcDelta.index, { id: "", name: "", args: "" });
            }
            const entry = acc.get(tcDelta.index)!;
            if (tcDelta.id) entry.id = tcDelta.id;
            if (tcDelta.function?.name) entry.name += tcDelta.function.name;
            if (tcDelta.function?.arguments) entry.args += tcDelta.function.arguments;
          }
        }

        if (finishReason === "stop" || acc.size === 0) break;

        // Rebuild sorted tool calls and push assistant message
        const toolCalls = [...acc.entries()]
          .sort(([a], [b]) => a - b)
          .map(([, tc]) => ({
            id: tc.id,
            type: "function" as const,
            function: { name: tc.name, arguments: tc.args },
          }));

        messages.push({ role: "assistant", content: null, tool_calls: toolCalls });

        const toolResults: OpenAI.Chat.ChatCompletionToolMessageParam[] = [];
        let submitted = false;

        for (const tc of toolCalls) {
          let args: Record<string, unknown>;
          try {
            args = JSON.parse(tc.function.arguments);
          } catch {
            continue;
          }

          if (tc.function.name === "extract_clauses") {
            const clauses = args.clauses as Array<unknown> | undefined;
            send({ type: "extract", count: clauses?.length ?? 0 });
            toolResults.push({ role: "tool", tool_call_id: tc.id, content: '{"success":true}' });
          } else if (tc.function.name === "assess_clause_risk") {
            send({ type: "assess", risk: args.risk, plain: args.plain, clause: args.quote });
            toolResults.push({ role: "tool", tool_call_id: tc.id, content: '{"success":true}' });
          } else if (tc.function.name === "submit_report") {
            send({ type: "complete", result: args });
            submitted = true;

            // Persist to Neo4j (fire-and-forget — don't block the stream)
            const url = req.headers.get("referer") ?? req.headers.get("origin") ?? "unknown";
            saveAnalysis(
              url,
              args.score as number,
              args.summary as string,
              (args.flags as Array<{ risk: string; plain: string; clause: string }>).map((f) => ({
                risk: f.risk as "high" | "medium" | "low",
                plain: f.plain,
                clause: f.clause,
              }))
            ).catch((e) => console.error("[neo4j] save failed:", e));
          }
        }

        if (submitted) {
          await writer.close();
          return;
        }

        messages.push(...toolResults);
      }

      send({ type: "error", message: "Agent did not produce a final report." });
    } catch (err: unknown) {
      send({ type: "error", message: err instanceof Error ? err.message : "Unknown error" });
    } finally {
      writer.close().catch(() => {});
    }
  })();

  return new Response(xform.readable, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
