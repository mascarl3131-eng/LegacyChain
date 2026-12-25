import { BookOpen, Dna, Globe2, Link2, Network, Route, Trophy } from 'lucide-react';
export const family = [
  { id: 'chain', label: 'navFamilyLegacy', icon: Link2 },
  { id: 'tree', label: 'navTree', icon: Network },
  { id: 'origins', label: 'navOrigins', icon: Dna },
  { id: 'journey', label: 'lifeJourneyTab', icon: Route },
  { id: 'book', label: 'navBook', icon: BookOpen },
  { id: 'challenges', label: 'navChal', icon: Trophy },
] as const;
export const community = [{ id: 'humanity', label: 'navHumanity', icon: Globe2 }] as const;
export const workspaceItems = [...community, ...family];