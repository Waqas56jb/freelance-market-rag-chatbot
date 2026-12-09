import { mockAnswers } from "../data/mockData";

/* Mock for now. Later only this file changes, to call the server.
   Resolves to { text, people?, source? }, or null when there is no answer. */

const normalize = (s) => s.trim().toLowerCase().replace(/[\s?.!]+$/, "");

export function sendMessage(text) {
  const match = mockAnswers.find((item) => normalize(item.question) === normalize(text));
  return Promise.resolve(match ? match.answer : null);
}
