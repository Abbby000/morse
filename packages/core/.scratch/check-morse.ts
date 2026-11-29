import { MorseError as FromPackage } from "@morse/core";
import { MorseError as FromLocal } from "../../core/src/internal/errors";
console.log("same module?", FromPackage === FromLocal);
console.log("pkg kind:", (FromPackage as unknown as { kind?: string }).kind);
console.log(
  "pkg instanceof local",
  new FromPackage("provider", "x (503) y") instanceof FromLocal,
);
