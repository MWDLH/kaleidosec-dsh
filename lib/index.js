/**
 * Host half of the bundle's package-root Loader entry.
 * Intentionally inert: the preset row, the command gate and the browser client
 * half do all the work. This module only gives the package root an importable
 * entry so dsh-client-modules can discover the dsh.client declaration.
 */
export const name = 'kaleidosec-dsh'
export function apply() {}
