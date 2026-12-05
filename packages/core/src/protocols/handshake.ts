/**
 * Version handshake. Compares the peer profile with the local protocol using
 * SemVer 2.0.0 rules read from https://semver.org/spec/v2.0.0.html.
 * A different major version is incompatible and closes the connection.
 */
import {
  PROTOCOL_VERSION,
  type HandshakeRejection,
  type HandshakeResult,
  type SessionProfile,
} from "./session";

const APPROVE_MODES = ["sync", "async", "none"] as const;
const CEILINGS = ["read-only", "propose", "apply", "autonomous"] as const;

const refuse = (code: number, message: string): HandshakeRejection => ({
  accepted: false,
  code,
  message,
});

/** Accept versions with the same major as the local protocol. */
export function negotiate(
  profile: SessionProfile,
): HandshakeResult | HandshakeRejection {
  if (
    typeof profile?.protocolVersion !== "string" ||
    typeof profile?.approve !== "string" ||
    !APPROVE_MODES.includes(
      profile.approve as (typeof APPROVE_MODES)[number],
    ) ||
    typeof profile?.policyCeiling !== "string" ||
    !CEILINGS.includes(profile.policyCeiling as (typeof CEILINGS)[number])
  )
    return refuse(-32600, "Invalid Request: bad session profile");

  const major = PROTOCOL_VERSION.split(".")[0];
  const range = `>=${major}.0.0 <${Number(major) + 1}.0.0`;
  let compatible = false;
  try {
    compatible = Bun.semver.satisfies(profile.protocolVersion, range);
  } catch {
    compatible = false;
  }
  if (!compatible)
    return refuse(
      -32001,
      `protocol version ${profile.protocolVersion} is incompatible`,
    );

  return { accepted: true, profile };
}
