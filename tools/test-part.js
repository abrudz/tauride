// The UI test files of one of `count` parts, for CI jobs that run the suite side by side. The files
// are dealt out in name order, as related files are of a similar length and have similar names.
// `spec` is e.g. `2/6`.
module.exports = (files, spec) => {
  const [, part, count] = (/^(\d+)\/(\d+)$/.exec(spec) || []).map(Number);
  if (!(part >= 1 && part <= count)) throw new Error(`Not a part of the suite: ${spec}`);
  return [...files].sort().filter((_, i) => i % count === part - 1);
};
