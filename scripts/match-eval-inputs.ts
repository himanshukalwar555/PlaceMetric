/**
 * Invented resumes for `npm run match:eval`, with the roles whose openings each should see first. `right` is what the
 * person is looking for, `near` what they could also do. Written before any result was seen: never change one because of a
 * result. A role comes from the title of a listing alone, which the ranking does not use as such.
 */
export type MatchCase = { id: string; right: string[]; near: string[]; text: string };

export const MATCH_CASES: MatchCase[] = [
  {
    id: "backend",
    right: ["Backend Engineer"], near: ["Full-Stack Engineer", "DevOps Engineer"],
    text: `Software engineer with 3 years on payment systems.
Skills: Java, Spring Boot, PostgreSQL, Redis, Kafka, Docker, REST APIs, Git
Experience
Software Engineer, Lendly, Pune. Built the ledger service that settles merchant payouts. Split a monolith into services that talk over Kafka. Cut the slowest endpoint from 900 ms to 120 ms with indexes and a Redis cache. On call for the payouts team, wrote runbooks after incidents.
Projects: a rate limiter library in Java with a token bucket and tests under load.
Education: B.Tech in Computer Science, 2023.`,
  },
  {
    id: "frontend",
    right: ["Frontend Engineer"], near: ["Full-Stack Engineer"],
    text: `Frontend developer who cares about fast and accessible interfaces.
Skills: JavaScript, TypeScript, React, Next.js, HTML, CSS, Tailwind CSS, Redux, Accessibility, Figma, Git
Experience
Frontend Developer, Shoply, Bengaluru. Rebuilt the checkout in React and TypeScript, with keyboard support and screen reader labels. Brought the largest contentful paint of the product page under 2 seconds. Maintained the component library that four teams use.
Projects: a drag and drop kanban board with offline support.
Education: B.Sc. in Information Technology, 2022.`,
  },
  {
    id: "fullstack",
    right: ["Full-Stack Engineer"], near: ["Backend Engineer", "Frontend Engineer"],
    text: `Full-stack developer, two years at an early startup, from database to screen.
Skills: TypeScript, React, Node.js, Express, MongoDB, PostgreSQL, Docker, AWS, REST APIs, GraphQL
Experience
Full-Stack Developer, Clinica, Hyderabad. Built the appointment booking product end to end: the React app, the Node.js API and the Postgres schema. Added billing with a payment gateway and webhooks. Shipped features weekly with the two founders.
Projects: a recipe sharing site with search, sign-in and image upload.
Education: B.Tech in Electronics, 2024.`,
  },
  {
    id: "data-analyst",
    right: ["Data Analyst"], near: ["Data Scientist", "Product Manager"],
    text: `Analyst who turns questions from the business into dashboards and answers.
Skills: SQL, Excel, Power BI, Tableau, Python, Pandas, Statistics, Communication
Experience
Business Analyst, FreshCart, Mumbai. Owned the weekly sales and retention dashboards in Power BI. Found with cohort analysis that late deliveries doubled churn in the first month. Automated a monthly report in SQL and Python that took two days by hand.
Projects: an analysis of ten years of Mumbai rainfall and train delays.
Education: B.Com with a certificate in business analytics, 2023.`,
  },
  {
    id: "data-scientist",
    right: ["Data Scientist"], near: ["Machine Learning Engineer", "Data Analyst"],
    text: `Data scientist with a background in statistics.
Skills: Python, R, SQL, Pandas, Scikit-learn, Statistics, A/B Testing, Machine Learning, Data Visualization
Experience
Data Scientist, Ridewise, Bengaluru. Designed and read experiments on pricing and driver incentives. Built a demand forecast by area and hour that planners use daily. Estimated the causal effect of discounts with difference in differences.
Projects: a churn model with careful validation and an explanation of each driver.
Education: M.Sc. in Statistics, 2022.`,
  },
  {
    id: "ml-engineer",
    right: ["Machine Learning Engineer"], near: ["Data Scientist", "Backend Engineer"],
    text: `Machine learning engineer who takes models to production.
Skills: Python, PyTorch, TensorFlow, Deep Learning, NLP, LLMs, MLOps, Docker, Kubernetes, AWS
Experience
ML Engineer, VoiceDesk, Bengaluru. Fine-tuned transformer models for intent detection in four Indian languages. Served them behind an API with batching at 40 ms. Built the training pipeline with experiment tracking and automatic evaluation before release. Added retrieval to a support assistant.
Projects: a small language model trained from scratch on Hindi text.
Education: M.Tech in Artificial Intelligence, 2023.`,
  },
  {
    id: "devops",
    right: ["DevOps Engineer"], near: ["Backend Engineer"],
    text: `Infrastructure engineer. I keep systems running and deployments boring.
Skills: Linux, AWS, Terraform, Kubernetes, Docker, CI/CD, Jenkins, Prometheus, Python, Bash
Experience
DevOps Engineer, Streamly, Chennai. Moved 30 services to Kubernetes with Terraform modules. Cut the deploy time from 40 to 6 minutes. Set up monitoring, alerts and on-call rotations, and lowered the cloud bill by a third.
Projects: a home cluster that rebuilds itself from Git.
Education: Diploma in Computer Engineering, 2021.`,
  },
  {
    id: "product-manager",
    right: ["Product Manager"], near: ["Data Analyst", "Product Designer"],
    text: `Product manager for consumer apps, formerly in customer support.
Skills: Product Strategy, Roadmapping, User Research, SQL, A/B Testing, Agile, Communication, Stakeholder Management
Experience
Associate Product Manager, Paylo, Bengaluru. Led the onboarding squad of six. Interviewed 40 customers, wrote the requirements and prioritised the roadmap with engineering and design. Raised completed sign-ups by 18 percent. Launched UPI autopay with legal and marketing.
Projects: a teardown of three grocery apps with suggestions.
Education: BBA, 2021.`,
  },
  {
    id: "designer",
    right: ["Product Designer"], near: ["Frontend Engineer", "Product Manager"],
    text: `Product designer working from research to polished screens.
Skills: Figma, User Research, Wireframing, Prototyping, Design Systems, Accessibility, HTML, CSS
Experience
UX Designer, Learnbee, Delhi. Redesigned the lesson player after usability tests with 25 students. Built the design system with tokens and documented components. Worked with engineers on details and motion.
Projects: a concept for a bus ticket app for people who do not read English.
Education: Bachelor of Design, 2022.`,
  },
  {
    id: "mobile",
    right: ["Mobile Developer"], near: ["Frontend Engineer", "Full-Stack Engineer"],
    text: `Android developer who also ships cross-platform apps.
Skills: Kotlin, Java, Android, Flutter, Firebase, REST APIs, Git
Experience
Android Developer, Medly, Pune. Built the medicine reminder app in Kotlin with offline sync, used by 200,000 people. Cut crashes to 0.2 percent of sessions. Released through the Play Store every two weeks.
Projects: an expense tracker in Flutter for Android and iOS.
Education: BCA, 2022.`,
  },
];
