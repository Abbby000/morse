const names = ["typescript", "ink", "react", "@types/bun"];
for (const name of names) {
  try {
    const spec = `${name}/package.json`;
    console.log(`${name} => ${import.meta.resolve(spec)}`);
  } catch (error) {
    console.log(`${name} => ERROR ${String(error).split("\n")[0]}`);
  }
}
console.log(`Bun ${Bun.version}`);
