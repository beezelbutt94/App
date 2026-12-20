// The existing founder action changes status only. Keep the offline seed inspection,
// with no privileged client, generation, automatic publishing or topic writes.
import { SEED_POSTS } from "../../../web/content/blog/seed.ts";
import { TOPIC_SEEDS } from "../../src/blog/topics.ts";

const args = process.argv.slice(2);
if (args.length !== 2 || args[0] !== "seed" || args[1] !== "--dry-run") {
  console.error("Unsupported admin operation. /admin/blog can review existing articles only. For local checks use seed --dry-run.");
  process.exitCode = 1;
} else {
  const keys = new Set<string>();
  for (const post of SEED_POSTS) {
    const key = JSON.stringify([post.locale, post.slug]);
    if (keys.has(key)) throw new Error("Duplicate blog seed identity");
    keys.add(key);
  }
  console.info(JSON.stringify({
    mode: "dry-run", existingSeeds: keys.size, topics: TOPIC_SEEDS.length, published: 0, aiCalls: 0,
  }));
}
