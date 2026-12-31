/**
 * 30 invented resumes with the skills that a careful reader would list, for tests/evals.test.ts.
 *
 * The labels were written before the extraction had been run on any of these texts, and committed first. Never change one
 * because of a result. The rule: a skill of our list counts when the text says that the person has used or learned it, by
 * its name, a common short form, or a tool or method that is part of it (Jest for Unit Testing, EC2 for AWS). It does not
 * count when the word means something else ("spring 2025", "the rest of the team") or when the person says they lack it.
 */
export type LabelledResume = { name: string; text: string; skills: string[] };

const resume = (name: string, skills: string, text: string): LabelledResume => ({ name, text, skills: skills.split(", ") });

export const LABELLED_RESUMES: LabelledResume[] = [
  resume("backend fresher", "Java, SQL, Spring Boot, REST APIs, MySQL, Git, Unit Testing, Problem Solving", `Final-year CSE student
Projects
Hostel Leave Portal: Java, Spring Boot and MySQL. Wrote 14 REST endpoints and JUnit tests for the approval rules.
Achievements: solved 380 problems on data structures and algorithms.
Skills: Java, SQL, Git`),
  resume("frontend fresher", "JavaScript, TypeScript, React, HTML, CSS, Tailwind CSS, Accessibility, Git", `Frontend intern, Marigold Tickets (Jan 2026 - Apr 2026)
- Rebuilt the seat picker in React and TypeScript so that it works with a keyboard and a screen reader (WCAG AA)
- Moved 40 pages from hand-written CSS to Tailwind
Skills: HTML5, CSS3, JavaScript (ES6), GitHub`),
  resume("words that are not skills", "Excel, Communication", `Operations executive, spring 2025 to present
I react quickly to customer complaints and make sure the rest of the team can go home on time.
Handled express deliveries across three hubs with a swift response to delays.
Kept the roster in Excel and presented weekly numbers to the area manager.`),
  resume("data analyst", "Python, SQL, Pandas, Statistics, Power BI, Excel, Data Visualization, Stakeholder Management", `Data Analyst, 2 years
- Automated the returns report with Python and pandas; it used to take a day in Excel
- Ran hypothesis tests on delivery slots and explained the result to stakeholders in finance
- Built 6 Power BI dashboards; quick charts in matplotlib
- Daily work in SQL on tables of 40 million rows`),
  resume("DevOps engineer", "AWS, Docker, Kubernetes, Terraform, CI/CD, Linux, Observability, Python, Git, Leadership", `DevOps Engineer, Peacock Payments
- Run 4 EKS clusters (k8s 1.31) on AWS and the Terraform that creates them
- Pipelines in GitHub Actions; images built with Docker and scanned before release
- Alerts and dashboards in Prometheus and Grafana
- Small tools in Python; at home on the Linux command line
- Mentored two interns`),
  resume("machine learning engineer", "Python, Machine Learning, Deep Learning, PyTorch, scikit-learn, NumPy, MLOps, Docker, NLP, LLMs", `ML Engineer
- Fine-tuned a transformer in PyTorch for complaint routing (natural language processing, 11 classes)
- Baselines in sklearn, features with NumPy
- Tracked experiments in MLflow and shipped models as Docker images
- Built a RAG prototype over policy documents
- Coursework: neural networks, machine learning, Python`),
  resume("product designer", "Figma, User Research, Wireframing, Interaction Design, Design Systems, Accessibility", `Product designer, 3 years
I run user interviews, draw wireframes on paper first and then in Figma, and test prototypes with five people a week.
Looked after a design system of 60 components, including contrast and focus states for accessibility.
Focus: interaction design for first-time internet users.`),
  resume("product manager", "Product Strategy, Agile, Stakeholder Management, Analytics, Requirements Gathering, SQL, User Research, Collaboration", `Associate Product Manager, Lantern Lending
- Own the product roadmap of the repayments app; write PRDs and user stories
- Work in two-week sprints with a cross-functional group of 9
- Pull my own numbers with SQL and Mixpanel
- Interview six users a month and share notes with stakeholders in risk and collections`),
  resume("Android developer", "Kotlin, Java, Android, REST APIs, Git, Unit Testing, CI/CD", `Android Developer (1.5 years)
- Wrote the offline mode of a delivery app in Kotlin with Room and WorkManager
- Replaced old Java activities with Jetpack Compose
- Consumed RESTful services with Retrofit; unit tests for all view models
- Releases through Jenkins; code on GitLab`),
  resume("Flutter developer", "Flutter, Android, iOS, REST APIs, Git", `Freelance app developer
Published 3 apps built with Flutter and Dart on the Play Store and the App Store, for Android and iOS.
Connected them to REST APIs and Firebase. Version control with Git.`),
  resume("C and systems", "C, C++, Linux, Python, Operating Systems, Git", `Embedded software trainee
Languages: C, C++, Python
- Wrote a UART driver in C for an STM32 board
- Built a toy scheduler for the operating systems course and traced it on Linux
- Reviewed patches with git send-email`),
  resume("section C is no language", "Python, Django, PostgreSQL, HTML, CSS", `Kavya R, B.Tech CSE, Section C
Class XII: Grade A
Library catalogue with Django and Postgres, templates in HTML and CSS.
Language of choice: Python`),
  resume("dot net developer", "C#, SQL, Azure, REST APIs, Microservices, Agile", `.NET developer, 4 years
- Split a billing monolith into 7 microservices in ASP.NET Core
- Hosted on Azure App Service; stored procedures in SQL Server
- Designed the public REST API used by 30 partners
- Scrum team of 8`),
  resume("full stack", "JavaScript, Node.js, Express, MongoDB, React, Redux, Next.js, Docker, Security", `Full-stack developer (MERN)
- Shop admin in React with Redux; public pages in Next.js
- API in Node and Express.js on MongoDB, with OAuth login
- docker-compose for local development
- JavaScript throughout`),
  resume("data engineer", "Python, Scala, SQL, Spark, Airflow, Kafka, AWS, PostgreSQL", `Data engineer
- PySpark and Scala jobs on EMR that read from S3
- 60 Airflow DAGs; ingestion from Kafka
- Marts in Postgres, modelled in SQL and tested
- Python for everything small`),
  resume("statistician", "R, Statistics, Excel, Data Visualization, Communication", `M.Sc. Statistics
- Thesis: survival analysis of 1,200 loan accounts in R
- Data visualization with ggplot2
- Presented a poster at the state statistics conference
- Teaching assistant for spreadsheets and basic probability`),
  resume("tester", "Java, End-to-end Testing, Unit Testing, SQL, Agile, CI/CD, Git", `QA engineer, 3 years
- 420 Selenium tests in Java, run by Jenkins every night
- Showed developers how to start with TDD
- Checked data with SQL queries
- Kanban board in Jira; tests live in the product's Git repository`),
  resume("missing skills stated", "Java, HTML", `Second-year student. I know Java and some HTML.
I have not learned Python or React yet and hope to do so during the internship.`),
  resume("cloud engineer", "GCP, Terraform, Kubernetes, Go, Linux, Observability, System Design", `Platform engineer
- Moved 30 services to Google Cloud (GKE, Cloud SQL)
- Infrastructure as code with Terraform modules
- Wrote a Kubernetes operator in Go
- Datadog monitors for every service
- Interested in distributed systems; Linux user since school`),
  resume("commerce graduate", "Excel, Communication, Collaboration, Leadership", `B.Com graduate
- Reconciled 900 invoices a month in Excel with lookups and pivot tables
- Led a team of 6 volunteers at the college fest
- Presentation on GST changes to 80 students
- Teamwork across accounts and sales`),
  resume("iOS developer", "Swift, iOS, Git, Unit Testing, GraphQL, Accessibility", `iOS Developer
Swift and SwiftUI, 2 apps with 90,000 downloads.
Moved the network layer from REST-like calls to GraphQL.
VoiceOver support for all screens after an accessibility audit.
XCTest unit testing, Git flow.`),
  resume("security student", "Python, Linux, Security, C, SQL", `Security enthusiast
- Solved 70 labs on the OWASP Top Ten, among them SQL injection and broken authentication
- Port scanner in Python
- Read and exploited small programs written in C on Linux`),
  resume("React Native", "React Native, TypeScript, Redux, Android, iOS, End-to-end Testing", `Mobile engineer
- One React Native code base for the Android and iOS apps of a grocery chain
- State in Redux Toolkit, all new code in TypeScript
- E2E tests with Detox before each release`),
  resume("laboratory words", "Python, Statistics, Communication", `M.Sc. Chemistry
- Prepared samples in a round-bottom flask and logged the spark ignition temperature
- Vitamin C assay for 40 fruit samples; rust prevention study on steel plates
- Statistical analysis of the results in Python
- Presented the findings at the department seminar`),
  resume("search engineer", "Java, Elasticsearch, Redis, gRPC, System Design, Microservices, Kafka", `Senior software engineer, search
- Elasticsearch cluster with 1.1 billion documents
- Query service in Java, gRPC between services, Redis for hot queries
- Planned for scalability: peak traffic is 9 times the average
- Index updates arrive over Apache Kafka; 12 microservices in total`),
  resume("PHP developer", "PHP, MySQL, JavaScript, HTML, CSS, Vue, Linux", `Web developer
Maintained 25 WordPress and Laravel sites (PHP, MySQL) on Linux servers.
Added a booking widget in Vue.js.
HTML, SCSS, JavaScript`),
  resume("data scientist", "Python, SQL, R, Machine Learning, Statistics, TensorFlow, Tableau, Pandas, Stakeholder Management", `Data scientist, consumer credit
- Default model (gradient boosting, AUC 0.81) in Python and SQL, taken over from an R script
- A/B testing of reminder messages with 200,000 people
- Image checks with Keras
- Monthly Tableau story for senior stakeholders
Tools: pandas, machine learning in production`),
  resume("web performance", "JavaScript, TypeScript, Angular, Web Performance, Unit Testing, CI/CD", `Senior frontend engineer
- Angular 19 shop with 3 million visits a month
- Core Web Vitals from red to green: LCP 4.1 s to 1.9 s
- Lighthouse budget in the GitLab CI pipeline
- Jest suite of 900 tests; JavaScript to TypeScript migration`),
  resume("Python web", "Python, FastAPI, Flask, PostgreSQL, Docker, Unit Testing, AWS, REST APIs", `Python developer
- Rewrote a Flask service in FastAPI; p95 fell from 700 ms to 120 ms
- PostgreSQL with Alembic migrations
- pytest with 88% coverage
- Runs in containers on EC2
- REST API documented with OpenAPI`),
  resume("generative AI student", "Python, LLMs, NLP, TypeScript, Next.js, Git, Problem Solving", `B.Tech AI, third year
- Study helper that answers from lecture notes with a large language model; Next.js front end in TypeScript
- Prompt engineering workshop for 60 juniors
- NLP elective: sentiment of 20,000 Hinglish reviews in Python
- DSA practice every day, code on GitHub`),
];
