import { extractText } from 'unpdf';

/** The text of a PDF, pages joined and lines kept. Throws when the bytes are not a readable PDF. */
export const pdfText = async (bytes: Uint8Array): Promise<string> => (await extractText(new Uint8Array(bytes), { mergePages: true })).text;
