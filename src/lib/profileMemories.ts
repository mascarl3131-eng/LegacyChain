// Family profile associations are identity based. Never use a person's display
// name, initials or their relatives' names as a substitute for their account ID.
import type { Message, TreeNode } from './data';

const SAMPLE_AUTHOR_NODE: Record<string, number> = {'1':4,'2':1,'3':3,'4':5};
const sampleFingerprint = (m: Message) =>
  JSON.stringify([m.id,m.a,m.y,m.text,m.e,m.type,m.lock,m.baby??null,m.dy??null]);

export function isProfileMemoryReadable(message: Message, viewerId: string | null, currentYear = new Date().getUTCFullYear()) {
  const isSealed = message.lock != null ? !Number.isInteger(message.lock) || message.lock > currentYear : message.type === 'capsule';
  return !isSealed || (!!viewerId && message.authorId === viewerId);
}

export function portraitCandidates(node:TreeNode, messages:Message[], viewerId:string|null, year=new Date().getUTCFullYear()) {
  return viewerId && node.userId ? messages.filter(message => message.authorId === node.userId &&
    Boolean(message.photo) && isProfileMemoryReadable(message,null,year) &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(message.id)) : [];
}
export function memoriesForProfile(
  node: TreeNode,
  messages: Message[],
  viewerId: string | null,
  untouchedDemoTree: boolean,
  sampleMessages: Message[],
): Message[] {
  const knownDemo = new Map(sampleMessages.map(item => [item.id,sampleFingerprint(item)]));
  return messages.filter(message => {
    if (viewerId) {
      return !!node.userId && message.authorId === node.userId && isProfileMemoryReadable(message,viewerId);
    }
    // Explicit matching for the known fictional fixture only. Guest-created
    // memories have no authoritative person ID; do not infer their author.
    return untouchedDemoTree && SAMPLE_AUTHOR_NODE[message.id] === node.id &&
      !message.authorId && !message.photo && !message.audioUrl && !message.videoUrl &&
      knownDemo.get(message.id) === sampleFingerprint(message);
  });
}
