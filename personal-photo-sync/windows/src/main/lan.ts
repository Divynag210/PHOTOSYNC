import { networkInterfaces } from 'node:os'

/** Adapters that lead to virtual machines on this PC, never to a phone. */
const VIRTUAL = /vethernet|wsl|hyper-v|virtualbox|vmware|docker|loopback/i
const PRIVATE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/

/** This PC's addresses on Wi-Fi, hotspot and wired home networks. */
export function localAddresses(interfaces: ReturnType<typeof networkInterfaces> = networkInterfaces()): string[] {
  return Object.entries(interfaces)
    .filter(([name]) => !VIRTUAL.test(name))
    .flatMap(([, addresses]) => addresses ?? [])
    .filter((a) => a.family === 'IPv4' && !a.internal && PRIVATE.test(a.address))
    .map((a) => a.address)
}
