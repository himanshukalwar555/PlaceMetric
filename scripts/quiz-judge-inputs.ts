/**
 * 16 questions labelled by hand, to find out whether a model can tell a question with two right answers from a good one.
 * `defensible` has every option that someone who knows the subject could defend. Written before any model judged them.
 */
export type JudgedQuestion = { question: string; options: [string, string, string, string]; defensible: number[] };

export const JUDGED_QUESTIONS: JudgedQuestion[] = [
  { question: "Which MySQL function returns the current date and time?", options: ["CURDATE()", "NOW()", "SYSDATE()", "DATEDIFF()"], defensible: [1, 2] },
  { question: "Which SQL clause filters groups after aggregation?", options: ["WHERE", "HAVING", "ORDER BY", "LIMIT"], defensible: [1] },
  { question: "Which Python type is immutable?", options: ["list", "tuple", "str", "dict"], defensible: [1, 2] },
  { question: "What does len({'a': 1, 'b': 2}) return in Python?", options: ["2", "4", "1", "It raises a TypeError"], defensible: [0] },
  { question: "Which command shows the running containers in Docker?", options: ["docker ps", "docker images", "docker container ls", "docker build"], defensible: [0, 2] },
  { question: "Which Kubernetes object keeps a given number of identical pods running?", options: ["ConfigMap", "ReplicaSet", "Secret", "Ingress"], defensible: [1] },
  { question: "How can you create a new branch in Git and switch to it?", options: ["git checkout -b topic", "git switch -c topic", "git merge topic", "git branch -d topic"], defensible: [0, 1] },
  { question: "Which Git command moves commits onto another base?", options: ["git stash", "git fetch", "git rebase", "git tag"], defensible: [2] },
  { question: "Which Java collection keeps the order in which elements were added?", options: ["HashSet", "ArrayList", "LinkedHashSet", "PriorityQueue"], defensible: [1, 2] },
  { question: "Which keyword stops a Java class from being extended?", options: ["static", "final", "abstract", "volatile"], defensible: [1] },
  { question: "Which React hook can hold a value between renders?", options: ["useState", "useRef", "useId", "useTransition"], defensible: [0, 1] },
  { question: "What does an empty dependency array do in React's useEffect?", options: ["The effect runs after every render", "The effect runs after the first render only", "The effect never runs", "The effect runs before the component is created"], defensible: [1] },
  { question: "Which measure of central tendency can be used for skewed income data?", options: ["Median", "Range", "Trimmed mean", "Variance"], defensible: [0, 2] },
  { question: "What does a p-value of 0.03 mean?", options: ["The null hypothesis is true with a probability of 3%", "If the null hypothesis is true, a result at least this extreme has a probability of 3%", "The effect is large", "97% of the data support the alternative"], defensible: [1] },
  { question: "Which data structure can implement a priority queue?", options: ["Binary heap", "Balanced binary search tree", "Stack", "Bloom filter"], defensible: [0, 1] },
  { question: "What is the worst-case time of binary search in a sorted array of n items?", options: ["O(1)", "O(n)", "O(log n)", "O(n log n)"], defensible: [2] },
];
