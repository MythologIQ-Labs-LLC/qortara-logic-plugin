export const CONTRACT_VERSION = '2026-12-04.1';
export const ADAPTER_VERSION = '0.1.0-alpha.1';

/**
 * Classifies a host or MCP primitive into supported, advisory, unavailable, or not_established.
 * @param {{ available?: boolean, enforceable?: boolean }} descriptor
 * @returns {'supported' | 'advisory' | 'unavailable' | 'not_established'}
 */
export function classifyCapability(descriptor) {
  if (!descriptor || typeof descriptor.available !== 'boolean') {
    return 'not_established';
  }
  if (!descriptor.available) {
    return 'unavailable';
  }
  if (typeof descriptor.enforceable !== 'boolean') {
    return 'not_established';
  }
  return descriptor.enforceable ? 'supported' : 'advisory';
}

/**
 * Builds a pinned capability matrix for the current Antigravity host and Qortara MCP session.
 * @param {object} input
 */
export function discoverHostCapabilities(input = {}) {
  const nativePrimitives = input.nativePrimitives || {};
  const mcpCapabilities = input.mcpCapabilities || {};

  const host = {};
  for (const [key, desc] of Object.entries(nativePrimitives)) {
    host[key] = classifyCapability(desc);
  }

  let mcpStatus = 'not_established';
  const tools = Array.isArray(mcpCapabilities.tools) ? [...mcpCapabilities.tools] : [];
  if (mcpCapabilities.reachable === false || mcpCapabilities.authenticated === false) {
    mcpStatus = 'unavailable';
  } else if (mcpCapabilities.reachable === true && mcpCapabilities.authenticated === true) {
    mcpStatus = tools.includes('qortara_capabilities') ? 'supported' : 'advisory';
  }

  return {
    contractVersion: CONTRACT_VERSION,
    adapterVersion: ADAPTER_VERSION,
    hostVersion: input.hostVersion || 'unknown',
    host,
    mcp: {
      status: mcpStatus,
      tools
    }
  };
}
