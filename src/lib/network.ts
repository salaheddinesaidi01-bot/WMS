import os from "node:os";

const VIRTUAL_INTERFACE_PATTERN =
  /^(lo|docker|br-|veth|vmnet|vboxnet|virbr|tun|tap|utun)/i;

export interface LocalNetworkInfo {
  ip: string;
  port: number;
  url: string;
  interfaceName: string | null;
}

/**
 * Récupère l'adresse IPv4 locale principale du PC serveur afin que
 * les autres postes du réseau LAN puissent se connecter facilement.
 */
export function getLocalNetworkInfo(): LocalNetworkInfo {
  const port = Number(process.env.PORT ?? 3000) || 3000;
  const interfaces = os.networkInterfaces();

  const candidates: Array<{ name: string; address: string; priority: number }> =
    [];

  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!addrs || VIRTUAL_INTERFACE_PATTERN.test(name)) {
      continue;
    }

    for (const addr of addrs) {
      if (addr.family !== "IPv4" || addr.internal) {
        continue;
      }

      let priority = 10;
      if (addr.address.startsWith("192.168.")) priority = 100;
      else if (addr.address.startsWith("10.")) priority = 90;
      else if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(addr.address)) priority = 80;

      candidates.push({ name, address: addr.address, priority });
    }
  }

  candidates.sort((a, b) => b.priority - a.priority);

  const selected = candidates[0];
  const ip = selected?.address ?? "127.0.0.1";

  return {
    ip,
    port,
    url: `http://${ip}:${port}`,
    interfaceName: selected?.name ?? null,
  };
}
