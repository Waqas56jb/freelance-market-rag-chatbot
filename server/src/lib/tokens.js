/* Token estimate for English text: about 4 characters per token. Used for chunk sizes only;
   billed tokens always come from the API's usage numbers. */
export const estimateTokens = (text) => Math.ceil(String(text).length / 4);
