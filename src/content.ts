import { FILMS } from "@/films";
import type { IsleId } from "@/world/layout";

export const LINKS = {
  email: "aryan.shaw2702@gmail.com",
  github: "https://github.com/Aryanshaw",
  linkedin: "https://www.linkedin.com/in/aryan-shaw-66784418b/",
  x: "https://x.com/AryanSh26265",
  medium: "https://medium.com/@aryanrot234",
  resume: "/Aryan_Resume.pdf",
};

export type Item = { title: string; line?: string; href?: string; cta?: string; href2?: string; cta2?: string; image?: string; /** When and where, on the card. */ when?: string; /** Two or three numbers worth knowing. */ facts?: [string, string][]; /** The longer account, opened on request. */ log?: { head: string; body: string[] }[]; stack?: string; /** Anywhere else to go. */ more?: [string, string][] };
export type Stop = { id: IsleId; label: string; place: string; line: string; items: Item[]; /** On the arrival card, before anyone goes ashore. */ links?: [string, string][] };

const M = "https://medium.com/@aryanrot234/";
/** A card says it in a line. The log says the rest, to anyone who asks. */
export const STOPS: Stop[] = [
  { id: "lagoon", label: "Projects", place: "Treasure Lagoon", line: "Four chests. All of them open.", items: [
    { title: "Melina Studio", line: "Cursor for canvas. You describe the change, it draws it.", when: "2026, live and open source", href: "https://melina.studio/", cta: "Visit", href2: "https://github.com/melina-studio/melina-studio", cta2: "Source", image: "/p/melina.webp", facts: [["Next.js", "and Konva, for the canvas"], ["Go", "and Postgres, behind it"]], stack: "Next.js, TypeScript, Tailwind, Konva, Go, Fiber, PostgreSQL and WebSockets", log: [
      { head: "What it is", body: ["An infinite canvas, like Figma, with someone on the other side of it. Select a few shapes, say \"make this a flowchart\", and watch it happen in place."] },
      { head: "What I built", body: ["The canvas itself, shared and live, where the model's tool calls arrive over a WebSocket and change real shapes instead of describing them.", "The part that lets a model see. It is handed the canvas with every shape labelled and measured, so \"the box on the left\" means one particular box.", "The front is Next.js, with Konva drawing the shapes. Behind it is a Go server on Fiber, with Postgres keeping every change.", "One set of tools that works across several model providers, so you can change which one is thinking without losing your place."] },
      { head: "The hard part", body: ["Models are good at words and vague about space. Most of the work went into making \"move that a little\" come out the same way twice."] } ] },
    { title: "Vindex", line: "A litigation workspace that knows Indian tax law.", when: "Live", href: "https://www.vindexindia.com/", cta: "Visit", image: "/p/vindex.webp", facts: [["200k+", "orders, acts and circulars"], ["Notice to reply", "in one workspace"]], stack: "Next.js, TypeScript, FastAPI, Go, PostgreSQL and Redis", log: [
      { head: "What it is", body: ["A tax notice arrives. Somewhere in two hundred thousand orders are the three that decide it. Vindex finds them, checks that their facts match yours, and drafts the reply from them."] },
      { head: "How it works", body: ["You describe the problem in your own words. It splits into four questions: the facts, the dates, the case law and the statute.", "Each one is searched by meaning. Then the orders are opened and read, and most are let go. An order stays only if its facts fit.", "What survives is set side by side with your notice, with the weak points marked."] },
      { head: "Who it is for", body: ["Lawyers and consultants working in customs, GST, central excise, service tax and foreign trade policy."] } ] },
    { title: "oldguy", line: "Ask how your code works. Get a short video back.", when: "2026, open source", href: "https://aryanshaw.github.io/oldguy/", cta: "Visit", href2: "https://github.com/Aryanshaw/oldguy", cta2: "Source", image: "/p/oldguy.webp", facts: [["Every claim", "cites its file and line"], ["6 templates", "from tutor to parkour"]], stack: "JavaScript, Claude Code plugin, local text to speech", log: [
      { head: "What it is", body: ["New repo, a forty-page design doc, and a thread that ends in \"let's hop on a call\". oldguy reads the source and answers with a few narrated chapters instead."] },
      { head: "How it works", body: ["It picks one flow, reads the real lines, and cuts any sentence whose quote doesn't match the code.", "A local voice narrates and captions are timed to it. Chapters render several at once on your own machine, and your repository is only ever read.", "Still lost at chapter three? Ask in the player. If a picture would help, it offers to film one more."] },
      { head: "Why it exists", body: ["Documentation is right on the day it is written. Code is right now."] } ] },
    { title: "TVA", line: "Your codebase rules, enforced on the change.", when: "2026, open source", href: "https://aryanshaw.github.io/TVA/", cta: "Visit", href2: "https://github.com/Aryanshaw/TVA", cta2: "Source", image: "/p/tva.webp", facts: [["0 built-in rules", "it reads yours"], ["0 dependencies", "Python 3.9 and up"]], stack: "Python, TypeScript, Claude Code plugin", log: [
      { head: "What it is", body: ["You wrote your conventions down. Coding agents read them, agree, and forget. The Code Variance Authority turns that document into checks, and runs them where nobody can forget."] },
      { head: "How it works", body: ["Prose goes in, checks come out. They run while the agent edits, at commit, at push and in CI.", "It reports only what a change adds, so yesterday's mess is not your problem today.", "It says where, which rule, and how bad. If it could not check something, it says that too, and why."] },
      { head: "What it won't do", body: ["It checks shape, not quality. An agent can still pass --no-verify. Its accuracy on a repository nobody tuned it on hasn't been measured yet, and the README says so."] } ] },
  ] },
  { id: "fort", label: "Work", place: "The Sea Wall", line: "Three flags I have served under.", items: [
    { title: "Atrean", line: "Questions in plain English, over seven million rows.", when: "Software Developer, AI. December 2023 to August 2025, Bengaluru", facts: [["7M+", "rows per dataset"], ["60%", "fewer hallucinations"], ["85%", "faster pipeline setup"]], stack: "Python, LangChain, LangGraph, ClickHouse, Airbyte, dbt", log: [
      { head: "The job", body: ["I led development of Atrean, an analytics platform where people ask a question in English and get an answer from their own data, across several files at once."] },
      { head: "What I did", body: ["Built the multi-agent backend with LangChain, LangGraph and hybrid search. Hallucinations fell by 60% and answer quality rose by 70%.", "Built the pipelines that feed it, Airbyte into ClickHouse through dbt, with over 90% of schema mapping right first time and setup 85% faster.", "Built a cash-on-delivery system for Deliveryplus, used across 600+ hubs by 3,000+ people, with Tecstract OCR tracking more than 600,000 uploads a day."] } ] },
    { title: "Instead", line: "Gave tax agents a memory that lasts.", when: "Software Engineer, full stack and AI. September 2025 to February 2026, Bengaluru", facts: [["30-40%", "more relevant answers"], ["Milvus", "long-term memory"]], stack: "Python, Go, Milvus", log: [
      { head: "The job", body: ["Instead makes tax software. Its agents were clever for exactly one conversation at a time."] },
      { head: "What I did", body: ["Built a persistent memory on Milvus embeddings, so an agent knows who it is talking to. Answers became 30 to 40% more relevant.", "Built an execution layer that turns an agent's intent into shell and EQL commands, so it can work on files and not only talk about them.", "Added live web search to the chat, and Go services that parse state tax schemas."] } ] },
    { title: "SurgeGrowth", line: "Rebuilt the agent system from the keel up.", when: "Full Stack AI Engineer, freelance. February 2026 to now, Bengaluru", facts: [["80-90%", "better query performance"], ["40%", "better context retention"]], href: LINKS.resume, cta: "Résumé", stack: "Python, TypeScript, MCP", log: [
      { head: "The job", body: ["Replace a legacy agent system while people are using it."] },
      { head: "What I did", body: ["Designed the RLM agent system that took over from the old one. Query performance improved by 80 to 90%.", "Designed MemTool, which decides what a long conversation should keep and what it can drop. Context retention went up by 40%.", "Built the internal tools and MCP servers the agents use, with prompts assembled to suit each tool.", "Worked with the founders on the product itself: what it should do, and what the interface should look like."] } ] },
  ] },
  { id: "yard", label: "Design", place: "The Boatyard", line: "How a thing gets made before anyone sees it.", items: [
    { title: "Keel first", line: "One sentence on what it is for. If I can't write it, I can't build it.", log: [{ head: "Seen in Melina Studio", body: ["\"Cursor for Canvas\" was the whole brief. So there is a canvas, there is somewhere to talk, and anything that was neither had to argue for its place."] }] },
    { title: "Then the ribs", line: "Structure before style. What is on the screen, in what order, and what isn't.", log: [{ head: "Seen in Vindex", body: ["A lawyer needs the answer, then the proof, then the doubt. The page is in that order: the finding first, each source open at the passage that says so, and the weak point marked instead of hidden."] }] },
    { title: "Then the planks", line: "Type, space, and every state. The empty one and the broken one too.", log: [{ head: "Seen in TVA", body: ["Its error is one line: where, how bad, which rule. When it can't check something, it has a separate answer for that, and gives the reason. The unhappy path got as much care as the happy one."] }] },
    { title: "Paint last", line: "Colour and motion, once it already works in bare wood.", log: [{ head: "Seen here", body: ["This sea was grey boxes first. The camera, the order of the islands and the words were settled before anything was allowed to look nice."] }] },
    { title: "The drawing table", line: "I draw portraits. It makes you fussy about two pixels.", log: [{ head: "Why it matters", body: ["I can take a product from the first sketch to the deployed system. Nothing gets lost in the handover, because there isn't one."] }] },
  ] },
  { id: "pages", label: "Writing", place: "The Reading Isle", line: "I write it down when something breaks.", items: [
    { title: "Async/await isn't enough", line: "Synchronous bottlenecks in FastAPI, and what to do about them.", href: M + "async-await-isnt-enough-solving-synchronous-bottlenecks-in-fastapi-6f9f152256a2", cta: "Read" },
    { title: "Any system library on AWS Lambda", line: "Getting the libraries Lambda left out to run there anyway.", href: M + "how-to-run-any-system-level-library-on-aws-lambda-cfc1412bda87", cta: "Read" },
    { title: "Postgres to ClickHouse", line: "An ELT flow with Airbyte and dbt, end to end.", href: M + "want-to-connect-postgres-to-your-clickhouse-lets-build-an-elt-flow-using-airbyte-and-dbt-52074baa5ab4", cta: "Read" },
    { title: "Raw Airbyte data to clean dbt models", line: "Transforming it dynamically, not one table at a time.", href: M + "airbyte-raw-data-transformation-using-dbt-dynamically-221de752733b", cta: "Read" },
    { title: "ClickHouse queries in parallel", line: "Running a list of them at once with clickhouse-driver.", href: M + "running-a-list-of-sql-queries-simultaneously-on-clickhouse-using-clickhouse-driver-2abf2c7fbb7f", cta: "Read" },
  ] },
  { id: "graves", label: "Drawings", place: "The Ship Graveyard", line: "After hours, I draw.", items: Array.from({ length: 8 }, (_, i) => ({ title: i === 1 ? "Hand-painted denim" : `Graphite on paper, ${["I", "", "II", "III", "IV", "V", "VI", "VII"][i]}` })) },
  { id: "films", label: "Films", place: "The Picture House", line: "Seats are free. The projectionist is opinionated.", items: FILMS.map((f) => ({ title: f.title, line: f.line, when: `${f.by}, ${f.year}` })) },
  { id: "forge", label: "Skills", place: "The Forge", line: "What I build with.", items: [
    { title: "Languages", line: "Python, TypeScript, JavaScript and Go.", log: [{ head: "And what sits on them", body: ["FastAPI, Express, Node, React, Next.js, Vue, Nuxt and React Native."] }] },
    { title: "Agents", line: "LangGraph, MCP, retrieval and memory.", log: [{ head: "The longer list", body: ["RAG pipelines, LangChain, LangGraph, RLM, vector search, and models from Anthropic, OpenAI and Groq."] }] },
    { title: "Data", line: "ClickHouse, Postgres and Redis, on AWS and GCP.", log: [{ head: "The longer list", body: ["ClickHouse, PostgreSQL, MongoDB, Redis, Pinecone and Milvus.", "AWS (EC2, S3, SES, SQS, Lambda), GCP, Docker and Nginx. Airbyte and dbt for moving it all around."] }] },
  ] },
  { id: "harbour", label: "Contact", place: "Lantern Harbour", line: "Someone left the light on.", links: [["Email", `mailto:${LINKS.email}`], ["X (Twitter)", LINKS.x], ["LinkedIn", LINKS.linkedin], ["GitHub", LINKS.github]], items: [
    { title: "Send word", line: "Bengaluru, and open to remote.", href: `mailto:${LINKS.email}`, cta: "Email me", href2: LINKS.x, cta2: "X (Twitter)", more: [["LinkedIn", LINKS.linkedin]] },
    { title: "Wanted", line: "Answers to Aryan. Approach with an interesting problem.", href: LINKS.github, cta: "GitHub", href2: LINKS.x, cta2: "X (Twitter)", more: [["Medium", LINKS.medium]] },
  ] },
];

/** Found in a bottle. */
export const LETTER = {
  to: "To whoever finds this,",
  body: [
    "Do not send help. Send someone who will tell me the padding is fine.",
    "My name is Aryan Shaw. I joined this ship as a software engineer. I am now also the captain, the crew and the entire design department. There was no storm. Everyone else simply read the roadmap.",
    "A short history. I took a degree in electronics and communication, and have barely looked at a circuit since. I went to Bengaluru to build AI instead. I gave agents a memory that lasts, which is more than I can say for my own. I cut one system's hallucinations by 60%. The other 40% are now my responsibility too.",
    "In my spare time I build tools for problems nobody asked me to fix. One explains your code to you in a video, because you were never going to read the doc. One stops AI agents ignoring your rules. It is stubborn and picky about small things. I can't think where it gets that.",
    "Supplies are holding. I have pencils, too many films, and a cap that says DAY OFF, which is the only fiction in this letter.",
    "If you are building something that has to work and also look right, I'm at the harbour. The light is on. I would have written sooner, but I was moving a button two pixels to the left.",
  ],
  sign: "Still afloat,", name: "Aryan",
  ps: "P.S. The enclosed photograph is recent. I was looking for the cursor.",
};
export const stop = (id: IsleId) => STOPS.find((s) => s.id === id)!;
