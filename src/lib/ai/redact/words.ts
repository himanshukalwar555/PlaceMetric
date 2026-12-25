/**
 * Word lists the redactor uses to tell names and addresses from ordinary resume text.
 * They only need to be good enough: a wrong guess costs the model a word of context,
 * and names are always substituted back exactly.
 */
import { ROLES, SKILLS } from "../../analysis/taxonomy";

const list = (s: string) => s.trim().split(/\s*\|\s*|\s*\n\s*/).filter(Boolean);
const words = (s: string) => s.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 1);
/** For a character class: the hyphen and every dash that PDFs and phones put in its place. */
export const DASH = String.raw`\-\u2010-\u2015\u2212`;
/** Only the letters, in lower case: "D'Souza" gives "dsouza". */
export const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}]/gu, "");

/** Indian cities, states and the country. Names that are also common personal names (Anand, Sagar, Puri, Kota) are left out. */
export const PLACES = list(`
  Bengaluru | Bangalore | Hyderabad | Secunderabad | Pune | Chennai | New Delhi | Delhi NCR | Delhi | Navi Mumbai | Mumbai | Kolkata | Greater Noida | Noida
  Gurugram | Gurgaon | Ghaziabad | Faridabad | Ahmedabad | Surat | Vadodara | Baroda | Rajkot | Gandhinagar | Bhavnagar | Jamnagar | Jaipur | Jodhpur | Udaipur
  Ajmer | Bikaner | Lucknow | Kanpur | Varanasi | Prayagraj | Allahabad | Agra | Meerut | Bareilly | Aligarh | Moradabad | Gorakhpur | Jhansi | Mathura
  Indore | Bhopal | Gwalior | Jabalpur | Ujjain | Nagpur | Nashik | Nasik | Aurangabad | Solapur | Kolhapur | Thane | Sangli | Satara | Amravati | Nanded | Ahmednagar
  Kochi | Cochin | Ernakulam | Thiruvananthapuram | Trivandrum | Kozhikode | Calicut | Thrissur | Kollam | Kannur | Kottayam | Palakkad | Coimbatore | Madurai
  Tiruchirappalli | Trichy | Tirunelveli | Vellore | Erode | Tiruppur | Thanjavur | Mysuru | Mysore | Mangaluru | Mangalore | Hubballi | Hubli | Dharwad | Belagavi
  Belgaum | Davangere | Shivamogga | Tumakuru | Udupi | Manipal | Visakhapatnam | Vizag | Vijayawada | Guntur | Nellore | Tirupati | Kakinada | Rajahmundry | Kurnool
  Warangal | Karimnagar | Nizamabad | Khammam | Patna | Gaya | Muzaffarpur | Bhagalpur | Ranchi | Jamshedpur | Dhanbad | Bokaro | Bhubaneswar | Cuttack | Rourkela
  Raipur | Bhilai | Bilaspur | Guwahati | Shillong | Imphal | Agartala | Siliguri | Howrah | Durgapur | Asansol | Kharagpur | Chandigarh | Mohali | Panchkula
  Ludhiana | Amritsar | Jalandhar | Patiala | Bathinda | Ambala | Panipat | Sonipat | Rohtak | Hisar | Karnal | Kurukshetra | Dehradun | Haridwar | Roorkee
  Shimla | Jammu | Srinagar | Panaji | Puducherry | Pondicherry
  Andhra Pradesh | Arunachal Pradesh | Assam | Bihar | Chhattisgarh | Goa | Gujarat | Haryana | Himachal Pradesh | Jharkhand | Karnataka | Kerala | Madhya Pradesh
  Maharashtra | Manipur | Meghalaya | Mizoram | Nagaland | Odisha | Orissa | Punjab | Rajasthan | Sikkim | Tamil Nadu | Tamilnadu | Telangana | Tripura
  Uttar Pradesh | Uttarakhand | West Bengal | India
`);

const HEADINGS = `
  about academic academics achievements activities address awards bio biodata career certificate certificates certifications competencies contact core cover curricular curriculum cv
  date declaration details education email employment experience extracurricular hobbies history information interests internship internships key languages letter mail me mobile name
  objective page passport percentage personal phone place portfolio professional profile projects project publications qualification qualifications reference references responsibilities
  resume signature skills strengths summary technical tools training vitae volunteer volunteering website work year
  aadhaar aadhar birth blood caste category citizenship father female gender group guardian height husband income known male marital married mother nationality no number occupation parent parents religion sex
  single spouse status tongue unmarried visa weight wife
`;

const JOBS = `
  accountant admin administrator analyst apprentice architect aspiring assistant associate back backend business certified chief cloud co consultant coordinator creative data dedicated
  demo designer detail developer devops director driven dynamic end engineer engineering enthusiast enthusiastic executive experienced expert final founder freelance freelancer fresher
  front frontend full fullstack graduate guest head highly hr human intern junior lead lecturer machine manager marketing member motivated officer open operations oriented owner
  passionate president principal product professor programmer qa quality research researcher resources result results sales scientist senior skilled software specialist stack
  student support team teacher tech technician test tester to trainee undergraduate user ux ui vice web writer hello hi dear
`;

const ORGANISATIONS = `
  academy analytics bank center centre college company corp corporation department enterprises faculty foundation global group inc industries institute institution international
  lab laboratories labs limited llc llp ltd national private public pvt school schools services solutions systems technologies technology university
  bachelor bachelors btech master masters mtech bsc msc bca mca mba phd diploma science arts commerce computer indian of and the in at for with from my is am
`;

const MONTHS = "january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec monday tuesday wednesday thursday friday saturday sunday";

/** Words that never start or continue a detected name: headings, job titles, organisations, skills, months and places. */
export const NOT_NAMES: ReadonlySet<string> = new Set([
  ...words(HEADINGS),
  ...words(JOBS),
  ...words(ORGANISATIONS),
  ...words(MONTHS),
  ...SKILLS.flatMap((s) => [s.name, ...(s.aliases ?? [])]).flatMap(words),
  ...ROLES.flatMap((r) => [r.title, ...r.aliases]).flatMap(words),
  ...PLACES.flatMap(words),
]);

/**
 * Names and addresses are recognised by their capitals, so a line typed without any (placeholders aside) is read as
 * if it were in Title Case. The length stays the same, so a position in the result is also one in the original.
 * A word after six digits stays lower case: that is what marks "560001 users" as a count.
 */
export const titleCaseLowerLines = (text: string) =>
  text.replace(/^(?:[^\p{Lu}\n]|\[[A-Z_]{4,16}\])+$/gmu, (line) => line.replace(/(?<![\p{L}\p{N}'’])(?<!\d{6}\s{1,2})\p{Ll}/gu, (c) => (c.toUpperCase().length === 1 ? c.toUpperCase() : c)));

/** Everyday words that are also names. On their own they stay in the text; as part of the full name they are still replaced. */
const NAMES_THAT_ARE_WORDS = `
  amber angel art august autumn baker banks bell bill black bond brown chase cook crystal dawn day dean dev faith field fields fox frank gold grace grant green happy hill honey hope
  hunter iris ivy jack joy king knight lake lane law lily lock long love lucky major mark marks mason max miles miller moon north page park pat pearl pope power powers price prince
  ram ray reed rice rich rose ruby sage sharp silver sky snow south star steel stone strong summer sunny swift wall waters wells west white will winter wise wolf wood woods worth young
  al an as be by do dr er he if it jo md mr mrs ms no on or so up us we
`;

export const AMBIGUOUS: ReadonlySet<string> = new Set([...NOT_NAMES, ...words(NAMES_THAT_ARE_WORDS)]);
