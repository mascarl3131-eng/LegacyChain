import type {TreeNode} from './data';

export const INITIAL_TREE: TreeNode[] = [
  { id: 1, n: 'Robert Doe', b: 1952, x: 180, y: 60, gen: 0 },
  { id: 2, n: 'Irène Doe', b: 1955, x: 360, y: 60, gen: 0 },
  { id: 3, n: 'Jean Doe', b: 1982, x: 120, y: 180, gen: 1 },
  { id: 4, n: 'Marie Doe', b: 1985, x: 300, y: 180, gen: 1 },
  { id: 5, n: 'Sophie Doe', b: 1988, x: 480, y: 180, gen: 1 },
  { id: 6, n: 'Lucas Doe', b: 2024, x: 210, y: 300, gen: 2 },
];

export const TREE_LINKS: [number, number][] = [[1,3],[1,4],[2,3],[2,4],[1,5],[2,5],[3,6],[4,6]];
