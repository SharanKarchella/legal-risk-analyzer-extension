import { runQuery } from "./neo4j";
import { randomUUID } from "crypto";

export type Flag = {
  risk: "high" | "medium" | "low";
  plain: string;
  clause: string;
};

export type AnalysisRecord = {
  id: string;
  url: string;
  score: number;
  summary: string;
  scannedAt: string;
  flags: Flag[];
};

export async function saveAnalysis(
  url: string,
  score: number,
  summary: string,
  flags: Flag[]
): Promise<string> {
  const id = randomUUID();

  await runQuery(
    `CREATE (d:Document {
       id: $id,
       url: $url,
       score: $score,
       summary: $summary,
       scannedAt: datetime()
     })
     WITH d
     UNWIND $flags AS flag
     CREATE (f:Flag {
       id: randomUUID(),
       risk: flag.risk,
       plain: flag.plain,
       clause: flag.clause
     })
     CREATE (d)-[:HAS_FLAG]->(f)`,
    { id, url, score, summary, flags }
  );

  return id;
}

export async function getHistory(limit = 20): Promise<AnalysisRecord[]> {
  const rows = await runQuery<{
    id: string;
    url: string;
    score: unknown;
    summary: string;
    scannedAt: string;
    flags: Array<{ risk: string; plain: string; clause: string }>;
  }>(
    `MATCH (d:Document)
     OPTIONAL MATCH (d)-[:HAS_FLAG]->(f:Flag)
     WITH d, collect({risk: f.risk, plain: f.plain, clause: f.clause}) AS flags
     RETURN d.id AS id, d.url AS url, d.score AS score,
            d.summary AS summary, toString(d.scannedAt) AS scannedAt,
            flags
     ORDER BY d.scannedAt DESC
     LIMIT $limit`,
    { limit }
  );

  return rows.map((r) => ({
    id: r.id,
    url: r.url,
    score: typeof r.score === "number" ? r.score : Number(r.score),
    summary: r.summary,
    scannedAt: r.scannedAt,
    flags: (r.flags ?? []).filter((f) => f.risk) as Flag[],
  }));
}
