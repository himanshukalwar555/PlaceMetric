# DevOps Engineer

## The work

DevOps engineers make it safe and easy to change software that people depend on. You build the path from a commit to production, run the servers or the cloud account behind it, and make sure that somebody notices when something breaks, before the customers do.

The work swings between two moods. Some days you automate something that others did by hand. On other days something is down, and you have to stay calm, find the cause and write down what was learned.

The names differ. Site reliability engineer, platform engineer and cloud engineer often overlap with this role. Many teams have on-call weeks, so ask how often they come and how many alerts there are at night.

## Skills that matter

Linux is the ground everything stands on: processes, files, permissions, networks and logs. Next come Docker, so that you know what a container really is, and Kubernetes, which many companies use to run them.

Learn one cloud well, usually AWS, beginning with networks, permissions, servers and storage. Then learn to describe all of it in files with Terraform instead of clicking.

CI/CD is the heart of the role, and any tool will do to learn it. Add Python or shell scripts for small jobs, and learn to measure systems with metrics, logs and alerts. Know enough about security to give each part only the rights that it needs.

## Ways in

Few people start here directly from college, although some companies hire trainees for cloud and operations teams. Common ways in are system administration, support, testing, and development work in a team where nobody else wanted to look after the releases.

You can begin where you are. If your project or team releases by hand, automate it. If nobody knows why the server was slow last night, set up monitoring. These are real stories for an interview.

Certificates from cloud providers can help to pass a first filter, above all for people without experience. They do not replace something that you have built and broken yourself.

## Interviews

Many interviews start with a situation: a website is slow, a pod keeps restarting, a disk is full. They want to see your order of steps. Say what you check first, what each result would tell you, and how you would keep the damage small meanwhile.

Expect Linux commands, questions on networks, containers and Kubernetes, and a talk about a pipeline that you built. There may be a small script to write, and in larger companies a coding round.

Have one real failure ready to talk about: what broke, how you found it, and what you changed. Blaming a person is a bad sign; finding the gap in the system is a good one.

## Projects to show

Take one small application, your own or an open one, and build everything around it: tests on every push, an image, a release without downtime, a dashboard and one useful alert. The application can be simple, because it is not the point.

Keep the whole setup in Git, so that you can delete it and bring it back with one command. Do that in front of an interviewer if you get the chance.

Write down what it costs and how you keep it low, and set a budget alert before you use any cloud. Then break something on purpose and write a short report about it, as you would after a real outage.
