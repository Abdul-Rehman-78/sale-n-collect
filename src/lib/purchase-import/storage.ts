export function encodePdfBase64(bytes: Buffer) {
  return bytes.toString("base64");
}

export function decodePdfBase64(data: string) {
  return Buffer.from(data, "base64");
}
