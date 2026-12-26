/**
 * npm run jobs:verify-boards: asks each board in src/lib/jobs/boards.ts once, and shows how many of its listings we
 * keep. Needs no key and no database. A board that is gone or that has nothing for us may leave the list.
 */
import { BOARDS } from "../src/lib/jobs/boards";
import { fetchBoard } from "../src/lib/jobs/sources";
import { errorCode } from "../src/lib/jobs/sync";

async function main() {
  const queue = [...BOARDS];
  let failed = 0;
  const worker = async () => {
    for (let board = queue.shift(); board; board = queue.shift()) {
      const name = `${board.source}/${board.token}`.padEnd(44);
      try {
        const { total, listings, unreadable } = await fetchBoard(board, fetch, []);
        if (unreadable) failed++;
        console.log(`${unreadable ? "FAIL" : listings.length ? "PASS" : "WARN"}  ${name} ${total} listings, ${listings.length} kept${unreadable ? `, ${unreadable} unreadable` : ""}`);
      } catch (err) {
        failed++;
        console.log(`FAIL  ${name} ${errorCode(err)}`);
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  console.log(`\n${BOARDS.length} boards, ${failed} failed.`);
  process.exit(failed ? 1 : 0);
}

void main();
