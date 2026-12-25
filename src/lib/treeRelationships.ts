import type { TreeNode } from './data';

// Links in the saved format encode direction and generation, but not peer type.
// Never infer partner status from a shared generation or shared child.
type RelativeLabel = 'treeReferencePerson'|'parent'|'child'|'grandparent'|'treeGrandchild'|'treeAncestor'|'treeDescendant'|'treeSameGeneration'|'sibling'|'treeAuntUncle'|'treeNieceNephew'|'treeCousin';

export function relativeMemberLabels(referenceId:number, nodes:TreeNode[], links:[number,number][]):Map<number,RelativeLabel> {
  const byId=new Map(nodes.map(node=>[node.id,node]));
  const reference=byId.get(referenceId), labels=new Map<number,RelativeLabel>();
  if(!reference) return labels;
  const parents=new Map<number,Set<number>>();
  const children=new Map<number,Set<number>>();
  const add=(map:Map<number,Set<number>>,from:number,to:number)=>{
    if(!map.has(from))map.set(from,new Set());
    map.get(from)!.add(to);
  };
  for(const [from,to] of links) {
    const a=byId.get(from),b=byId.get(to);
    if(!a||!b||a.gen>=b.gen)continue;
    add(parents,to,from);add(children,from,to);
  }
  const reachable=(map:Map<number,Set<number>>,start:number)=>{
    const seen=new Set([start]),pending=[start];
    while(pending.length){for(const id of map.get(pending.pop()!)||[]){if(!seen.has(id)){seen.add(id);pending.push(id)}}}
    seen.delete(start);return seen;
  };
  const ancestors=reachable(parents,referenceId), descendants=reachable(children,referenceId);
  const directParents=(id:number)=>[...(parents.get(id)||[])].filter(p=>byId.get(p)?.gen===(byId.get(id)?.gen??0)-1);
  const referenceParents=directParents(referenceId);
  const siblings=(a:number,b:number)=>{
    if(a===b||byId.get(a)?.gen!==byId.get(b)?.gen)return false;
    const bParents=new Set(directParents(b));
    const sharedChild=[...(children.get(a)||[])].some(c=>children.get(b)?.has(c));
    return !sharedChild&&directParents(a).some(p=>bParents.has(p));
  };
  for(const member of nodes){
    const memberId=member.id, gap=member.gen-reference.gen;
    if(memberId===referenceId)labels.set(memberId,'treeReferencePerson');
    else if(gap<0&&ancestors.has(memberId))labels.set(memberId,gap===-1?'parent':gap===-2?'grandparent':'treeAncestor');
    else if(gap>0&&descendants.has(memberId))labels.set(memberId,gap===1?'child':gap===2?'treeGrandchild':'treeDescendant');
    else if(gap===-1&&referenceParents.some(p=>siblings(memberId,p)))labels.set(memberId,'treeAuntUncle');
    else if(gap===1&&directParents(memberId).some(p=>siblings(p,referenceId)))labels.set(memberId,'treeNieceNephew');
    else if(gap===0){
      const cousin=directParents(memberId).some(p=>referenceParents.some(r=>siblings(p,r)));
      labels.set(memberId,siblings(memberId,referenceId)?'sibling':cousin?'treeCousin':'treeSameGeneration');
    }
  }
  return labels;
}

export function relativeMemberLabel(memberId:number, referenceId:number, nodes:TreeNode[], links:[number,number][]):RelativeLabel|null {
  return relativeMemberLabels(referenceId,nodes,links).get(memberId)??null;
}
