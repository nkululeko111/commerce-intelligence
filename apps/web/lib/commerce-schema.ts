export function isMissingSchemaColumn(error: { code?: string } | null) {
  return error !== null && ['PGRST204', '42703'].includes(error.code ?? '');
}
