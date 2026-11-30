declare const capabilityBrand: unique symbol;

export type CapabilityId = string & { readonly [capabilityBrand]: true };

export function capabilityId(value: string): CapabilityId | null {
  if (!/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)*$/.test(value)) return null;
  return value as CapabilityId;
}

export function toolCapabilityId(name: string): CapabilityId | null {
  return capabilityId(`tool.${name}`);
}
