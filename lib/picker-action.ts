/** Only documented terminal Picker actions may close the dialog or change a record. */
export type TerminalPickerAction = 'picked' | 'cancel' | 'error';

export function terminalPickerAction(value: unknown, documented?: { PICKED?: unknown; CANCEL?: unknown; ERROR?: unknown }): TerminalPickerAction | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const action = value.trim().toLowerCase();
  for (const canonical of ['picked', 'cancel', 'error'] as const) {
    const sdkValue = documented?.[canonical.toUpperCase() as 'PICKED' | 'CANCEL' | 'ERROR'];
    if (action === canonical || (typeof sdkValue === 'string' && action === sdkValue.toLowerCase())) return canonical;
  }
  return null;
}
