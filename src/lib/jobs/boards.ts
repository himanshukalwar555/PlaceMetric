/**
 * Companies that hire in India and publish their openings through a public job board API. `company` is the name we show,
 * and it has to match how other sites write it, or the same opening from JSearch is not recognised.
 * After a change, run `npm run jobs:verify-boards`.
 */
export type BoardSource = "greenhouse" | "lever" | "ashby";
export type Board = { source: BoardSource; token: string; company: string };

const TOKENS: Record<BoardSource, Record<string, string>> = {
  greenhouse: {
    alphasense: "AlphaSense", celonis: "Celonis", coinbase: "Coinbase", commvault: "Commvault", coupang: "Coupang", databricks: "Databricks",
    druva: "Druva", fivetran: "Fivetran", fourkites: "FourKites", gitlab: "GitLab", glance: "Glance", gomotive: "Motive", groww: "Groww",
    hackerrank: "HackerRank", harnessinc: "Harness", highradius: "HighRadius", inmobi: "InMobi", mongodb: "MongoDB", netskope: "Netskope",
    okta: "Okta", project44: "project44", purestorage: "Pure Storage", razorpaysoftwareprivatelimited: "Razorpay", rubrik: "Rubrik",
    sigmoid: "Sigmoid", smartsheet: "Smartsheet", sumologic: "Sumo Logic", toast: "Toast", truecaller: "Truecaller", twilio: "Twilio",
    zenoti: "Zenoti", zetaglobal: "Zeta Global", zscaler: "Zscaler",
  },
  lever: {
    cred: "CRED", egen: "Egen", entrata: "Entrata", fampay: "FamPay", gohighlevel: "HighLevel", hevodata: "Hevo Data", jumpcloud: "JumpCloud",
    levelai: "Level AI", meesho: "Meesho", mindtickle: "Mindtickle", netomi: "Netomi", nium: "Nium", paytm: "Paytm", sonatype: "Sonatype", zeta: "Zeta",
  },
  ashby: { atlan: "Atlan", certa: "Certa", clickhouse: "ClickHouse", ema: "Ema", sarvam: "Sarvam", signoz: "SigNoz", smallest: "Smallest.ai" },
};

export const BOARD_SOURCES = Object.keys(TOKENS) as BoardSource[];
export const BOARDS: Board[] = BOARD_SOURCES.flatMap((source) => Object.entries(TOKENS[source]).map(([token, company]) => ({ source, token, company })));
