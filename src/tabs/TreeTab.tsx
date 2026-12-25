import { draftStorage } from '../lib/vault';
import { useFamilyDraft } from '@/lib/familySync';
import { useOnline } from '../lib/connectivity';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Focus, List, Maximize2, MessageCircle, Network, Plus, Search, UserRound, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useStore } from '@/lib/store';
import { t } from '@/lib/i18n';
import { getCountryOptions } from '@/lib/countries';
import { INITIAL_TREE, TREE_LINKS } from '@/lib/treeSeed';
import type { TreeNode } from '@/lib/data';
import { relativeMemberLabels } from '@/lib/treeRelationships';
import MessageMedia from '@/components/MessageMedia';
import './premium-interior.css';

const GEN_COLORS = ['#C084FC', '#00FFD1', '#FFB347'];
const CARD_WIDTH = 152;
const CARD_HEIGHT = 94;
const CARD_GAP = 66;
const ROW_GAP = 142;
const CANVAS_PAD_X = 72;
const CANVAS_PAD_Y = 45;
const DEFAULT_ROOT_GEN = 1;
const normalizePersonName = (name: string) => name
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
  .trim()
  .replace(/\s+/g, ' ')
  .toLocaleLowerCase();
const firstNameOf = (name: string) => normalizePersonName(name).split(' ')[0] || '';
const genColor = (gen: number) => GEN_COLORS[Math.abs(gen) % GEN_COLORS.length];
export default function TreeTab() {
  const {session, activeFamilyId} = useStore();
  return <FamilyTree key={session ? JSON.stringify([session.user.id, activeFamilyId]) : 'guest'} />;
}

function FamilyTree() {
  const { lang, msgs, session, activeFamilyId, showNotif } = useStore();
  const { draft, raw, save, discard, loaded: markLoaded } = useFamilyDraft('tree');
  const revision = useRef<string | null>(draft?.revision ?? null);
  const online = useOnline();
  const [loaded, setLoaded] = useState(!session || !!draft);
  const [treeNodes, setTreeNodes] = useState<TreeNode[]>(() => {
    if (session) return (draft?.payload.nodes as TreeNode[]) ?? [];
    try {
      const data = JSON.parse(draftStorage.getItem('legacychain-guest-tree') || 'null');
      if (Array.isArray(data?.nodes) && Array.isArray(data.links)) return data.nodes;
    } catch { /* Start with the sample tree. */ }
    return INITIAL_TREE;
  });
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasScrollerRef = useRef<HTMLDivElement>(null);
  const panRef = useRef({ active: false, pointerId: -1, x: 0, y: 0, scrollLeft: 0, scrollTop: 0 });
  const touchPanRef = useRef({ active: false, x: 0, y: 0, scrollLeft: 0, scrollTop: 0, moved: false });
  const pinchRef = useRef({ active: false, startDistance: 0, startZoom: 1 });
  const suppressClickRef = useRef(false);
  const [links, setLinks] = useState<[number, number][]>(() => {
    if (session) return (draft?.payload.links as [number, number][]) ?? [];
    try {
      const data = JSON.parse(draftStorage.getItem('legacychain-guest-tree') || 'null');
      if (Array.isArray(data?.nodes) && Array.isArray(data.links)) return data.links;
    } catch { /* Start with the sample tree. */ }
    return TREE_LINKS;
  });
  const [showAdd, setShowAdd] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [focusId, setFocusId] = useState<number | null>(null);
  const [view, setView] = useState<'tree' | 'list'>('tree');
  const [generation, setGeneration] = useState<'all' | number>('all');
  const [query, setQuery] = useState('');
  const [zoom, setZoom] = useState(1);
  const [isPanning, setIsPanning] = useState(false);
  const [fn, setFn] = useState('');
  const [ln, setLn] = useState('');
  const [by, setBy] = useState('');
  const [birthCountry,setBirthCountry]=useState('');
  const countries=useMemo(()=>getCountryOptions(lang),[lang]);
  const [rel, setRel] = useState('child');
  const [relativeTo, setRelativeTo] = useState(treeNodes[3]?.id || treeNodes[0]?.id || 0);
  const [editFn, setEditFn] = useState('');
  const [editLn, setEditLn] = useState('');
  const [editBy, setEditBy] = useState('');
  const [editCountry,setEditCountry]=useState('');
  const [editRel, setEditRel] = useState('child');
  const [editRelativeTo, setEditRelativeTo] = useState(0);
  const [cloudReady, setCloudReady] = useState(false);
  // Only the untouched in-memory sample may be replaced when starting a tree.
  const isDemoTree = !session && treeNodes === INITIAL_TREE;
  const [editingId, setEditingId] = useState<number | null>(null);


  const selectedMem = treeNodes.find(node => node.id === selectedId) || null;
  const focusMem = treeNodes.find(node => node.id === focusId) || null;
  const editableRelatives = selectedMem ? treeNodes.filter(node => node.id !== selectedMem.id) : [];

  useEffect(() => {
    if (!showAdd && !selectedId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (showAdd) setShowAdd(false);
      else setSelectedId(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedId, showAdd]);
  const visibleNodes = useMemo(() => treeNodes.filter(node => {
    const matchesGeneration = generation === 'all' || node.gen === generation;
    const matchesQuery = node.n.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
    return matchesGeneration && matchesQuery;
  }), [generation, query, treeNodes]);
  const visibleIds = useMemo(() => new Set(visibleNodes.map(node => node.id)), [visibleNodes]);
  const treeNodeMap = useMemo(() => new Map(treeNodes.map(node => [node.id, node])), [treeNodes]);
  const generationValues = useMemo(() => [...new Set(treeNodes.map(node => node.gen))].sort((a, b) => a - b), [treeNodes]);
  const generationIndex = useMemo(() => new Map(generationValues.map((gen, index) => [gen, index])), [generationValues]);
  const layout = useMemo(() => {
    const nodeMap = new Map(treeNodes.map(node => [node.id, node]));
    const childrenByParent = new Map<number, number[]>();
    const parentsByChild = new Map<number, number[]>();
    links.forEach(([from, to]) => {
      if (!nodeMap.has(from) || !nodeMap.has(to)) return;
      const children = childrenByParent.get(from) || [];
      children.push(to);
      childrenByParent.set(from, children);
      const parents = parentsByChild.get(to) || [];
      parents.push(from);
      parentsByChild.set(to, parents);
    });

    const groups = new Map<number, TreeNode[]>();
    treeNodes.forEach(node => {
      const items = groups.get(node.gen) || [];
      items.push(node);
      groups.set(node.gen, items);
    });

    const positions = new Map<number, { x: number; y: number }>();
    let canvasWidth = 760;

    generationValues.forEach(gen => {
      const count = (groups.get(gen) || []).length;
      canvasWidth = Math.max(canvasWidth, (count * CARD_WIDTH) + (Math.max(0, count - 1) * CARD_GAP) + CANVAS_PAD_X * 2);
    });
    generationValues.forEach(gen => {
      const anchor = (node: TreeNode) => {
        const parentPositions = (parentsByChild.get(node.id) || []).map(id => positions.get(id)?.x).filter((x): x is number => typeof x === 'number');
        return parentPositions.length ? parentPositions.reduce((sum, x) => sum + x, 0) / parentPositions.length : Number.POSITIVE_INFINITY;
      };
      const sorted = (groups.get(gen) || []).slice().sort((a,b) => anchor(a)-anchor(b) || a.b-b.b || a.n.localeCompare(b.n) || a.id-b.id);
      // Put known same-generation links and co-parents next to one another.
      // Legacy links don't distinguish a partner from a sibling; proximity does not label either.
      const items: TreeNode[] = [];
      const pending = new Map(sorted.map(node => [node.id,node]));
      const sharedChild = (a: number,b: number) => (childrenByParent.get(a)||[]).some(id =>
        nodeMap.get(id)!.gen > gen && (childrenByParent.get(b)||[]).includes(id));
      for(const node of sorted) {
        if(!pending.delete(node.id)) continue;
        items.push(node);
        for(const peer of pending.values()) {
          if(sharedChild(node.id,peer.id) || (childrenByParent.get(node.id)||[]).includes(peer.id) || (childrenByParent.get(peer.id)||[]).includes(node.id)) {
            items.push(peer); pending.delete(peer.id);
          }
        }
      }
      const totalWidth = items.length ? (items.length * CARD_WIDTH) + ((items.length - 1) * CARD_GAP) : 0;
      const startX = Math.max(CANVAS_PAD_X, (canvasWidth - totalWidth) / 2);
      const row = generationIndex.get(gen) || 0;
      items.forEach((node, index) => {
        positions.set(node.id, {
          x: Math.round(startX + index * (CARD_WIDTH + CARD_GAP)),
          y: Math.round(CANVAS_PAD_Y + row * ROW_GAP),
        });
      });
    });

    return {
      positions,
      canvasWidth,
      canvasHeight: Math.max(390, CANVAS_PAD_Y * 2 + generationValues.length * CARD_HEIGHT + Math.max(0, generationValues.length - 1) * (ROW_GAP - CARD_HEIGHT)),
    };
  }, [generationIndex, generationValues, links, treeNodes]);

  // A singular search result may be outside the viewport of a large tree.
  // Center that result without changing its saved coordinates or relationships.
  useEffect(() => {
    if (view !== 'tree' || !query.trim() || visibleNodes.length !== 1) return;
    const scroller = canvasScrollerRef.current;
    const pos = layout.positions.get(visibleNodes[0].id);
    if (!scroller || !pos) return;
    scroller.scrollTo({
      left: Math.max(0, (pos.x + CARD_WIDTH / 2) * zoom - scroller.clientWidth / 2),
      top: Math.max(0, (pos.y + CARD_HEIGHT / 2) * zoom - scroller.clientHeight / 2),
      behavior: 'auto',
    });
  }, [view, query, visibleNodes, layout, zoom]);

  // Reuse the exact existing access/matching rule instead of re-scanning messages
  // on each pan, zoom, filter or selection render.
  const nodeMessages = useMemo(() => new Map(treeNodes.map(node => {
    const nodeName = normalizePersonName(node.n);
    const nodeFirst = firstNameOf(node.n);
    return [node.id, msgs.filter(message => {
      if (node.userId && message.authorId) return message.authorId === node.userId;
      if (session) return false;
      const authorName = normalizePersonName(message.a);
      const authorFirst = firstNameOf(message.a);
      return authorName === nodeName || (!!nodeFirst && authorFirst === nodeFirst);
    })] as const;
  })), [treeNodes, msgs, session]);
  const getNodeMsgs = (node: TreeNode) => nodeMessages.get(node.id) ?? [];

  const generationLabel = (gen: number) =>
    t('treeGeneration', lang) + ' ' + new Intl.NumberFormat(lang).format(gen - (generationValues[0] ?? gen) + 1);
  const relationLabels = useMemo(() => focusId===null ? new Map() : relativeMemberLabels(focusId,treeNodes,links), [treeNodes,links,focusId]);
  const relationText = (node: TreeNode) => {
    const key = relationLabels.get(node.id);
    return key ? t(key, lang) : '';
  };

  const selectFocus = (id: number) => {
    setFocusId(id);
    setSelectedId(id);
    setRelativeTo(id);
    setQuery('');
    setGeneration('all');
  };
  const clearFocus = () => {
    setFocusId(null);
    setSelectedId(null);
    window.requestAnimationFrame(() => centerTree());
  };
  const focusPosition = focusMem ? layout.positions.get(focusMem.id) : undefined;
  const focusX = focusPosition?.x;
  const focusY = focusPosition?.y;
  useEffect(() => {
    if (view !== 'tree' || focusX === undefined || focusY === undefined) return;
    const frame = requestAnimationFrame(() => {
      const scroller = canvasScrollerRef.current;
      if(!scroller) return;
      scroller.scrollTo({
        left: Math.max(0,(focusX+CARD_WIDTH/2)*zoom-scroller.clientWidth/2),
        top: Math.max(0,(focusY+CARD_HEIGHT/2)*zoom-scroller.clientHeight/2),
        behavior:'auto',
      });
    });
    return () => cancelAnimationFrame(frame);
  },[focusId,focusX,focusY,view,zoom]);
  useEffect(() => {
    if(focusId !== null && !focusMem) setFocusId(null);
  },[focusId,focusMem]);

  const getRelationMeta = useCallback((memberId: number) => {
    const outgoing = links.find(([from]) => from === memberId);
    const incoming = links.find(([, to]) => to === memberId);
    if (outgoing) {
      const referenceId = outgoing[1];
      const member = treeNodes.find(node => node.id === memberId);
      const reference = treeNodes.find(node => node.id === referenceId);
      if (member && reference) {
        const gap = reference.gen - member.gen;
        if (gap >= 2) return { relation: 'grandparent', referenceId };
        if (gap === 1) return { relation: 'parent', referenceId };
        if (gap === 0) return { relation: 'sibling', referenceId };
      }
      return { relation: 'parent', referenceId };
    }
    if (incoming) {
      const referenceId = incoming[0];
      const member = treeNodes.find(node => node.id === memberId);
      const reference = treeNodes.find(node => node.id === referenceId);
      if (member && reference) {
        const gap = member.gen - reference.gen;
        if (gap >= 1) return { relation: 'child', referenceId };
        if (gap === 0) return { relation: 'sibling', referenceId };
      }
      return { relation: 'child', referenceId };
    }
    const fallback = treeNodes.find(node => node.id !== memberId)?.id || 0;
    return { relation: 'child', referenceId: fallback };
  }, [links, treeNodes]);

  const buildNodeDraft = (memberId: number, relation: string, referenceId: number, firstName: string, lastName: string, birthYear: string) => {
    const current = treeNodes.find(node => node.id === memberId);
    const reference = treeNodes.find(node => node.id === referenceId && node.id !== memberId) || null;
    let gen = current?.gen ?? DEFAULT_ROOT_GEN;
    if (reference) {
      gen = reference.gen;
      if (relation === 'parent') gen = reference.gen - 1;
      if (relation === 'grandparent') gen = reference.gen - 2;
      if (relation === 'child') gen = reference.gen + 1;
      if (relation === 'sibling' || relation === 'partner') gen = reference.gen;
    }
    return {
      reference,
      node: {
        id: memberId,
        n: `${firstName.trim()} ${lastName.trim()}`.trim(),
        b: parseInt(birthYear, 10) || current?.b || new Date().getFullYear(),
        x: current?.x || 0,
        y: current?.y || 0,
        gen,
        userId: current?.userId,
        birthCountry: editCountry || undefined,
      } as TreeNode,
    };
  };

  const persistTree = async (nextNodes: TreeNode[], nextLinks: [number, number][]) => {
    if (!session) {
      try {
        draftStorage.setItem('legacychain-guest-tree', JSON.stringify({nodes: nextNodes, links: nextLinks}));
        return true;
      } catch {
        showNotif(lang === 'fr' ? 'Enregistrement local impossible' : 'Unable to save locally', '#FF6B6B');
      }
      return;
    }
    setCloudReady(false);
    return save({nodes: nextNodes, links: nextLinks}, revision.current);
  };

  useEffect(() => {
    if (!session?.access_token || !activeFamilyId || raw || !online) return;
    let active = true;
    const loadTree = async () => {
      try {
        const response = await fetch(`/api/family-tree?familyId=${encodeURIComponent(activeFamilyId)}`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !active) return;
        const remoteNodes = Array.isArray(data.nodes) ? data.nodes as TreeNode[] : [];
        const remoteLinks = Array.isArray(data.links) ? data.links as [number, number][] : [];
        if (!Array.isArray(data.nodes) || !Array.isArray(data.links)) return;
        markLoaded();
        revision.current = data.updatedAt ?? null;
        setTreeNodes(remoteNodes);
        setLinks(remoteLinks);
        setRelativeTo(current => current || remoteNodes[0]?.id || 0);
        setLoaded(true);
        setCloudReady(true);
      } catch {
        if (active) setCloudReady(false);
      }
    };

    void loadTree();
    const timer = window.setInterval(() => void loadTree(), 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [activeFamilyId, session?.access_token, setTreeNodes, raw, online, markLoaded]);

  // Keep the edit form intact during polling, resetting only when selection changes.
  if (selectedId && !selectedMem) setSelectedId(null);
  if (relativeTo && !treeNodes.some(node => node.id === relativeTo)) setRelativeTo(treeNodes[0]?.id || 0);
  if (!selectedMem && editingId !== null) setEditingId(null);
  if (selectedMem && editingId !== selectedMem.id) {
    setEditingId(selectedMem.id);
    const parts = selectedMem.n.split(' ');
    const meta = getRelationMeta(selectedMem.id);
    setEditFn(parts[0] || '');
    setEditLn(parts.slice(1).join(' '));
    setEditBy(String(selectedMem.b || ''));
    setEditCountry(selectedMem.birthCountry||'');
    setEditRel(meta.relation);
    setEditRelativeTo(meta.referenceId);
  }

  const addMember = () => {
    if (!fn.trim()) return;
    if (isDemoTree) {
      const id = 1;
      const newNode: TreeNode = {
        id,
        n: `${fn.trim()} ${ln.trim() || ''}`.trim(),
        b: parseInt(by) || new Date().getFullYear(),
        birthCountry: birthCountry||undefined,
        x: 295,
        y: 0,
        gen: DEFAULT_ROOT_GEN,
      };
      const nextNodes = [newNode];
      const nextLinks: [number, number][] = [];
      setTreeNodes(nextNodes);
      setLinks(nextLinks);
      void persistTree(nextNodes, nextLinks);
      setFn('');
      setLn('');
      setBy('');setBirthCountry('');
      setShowAdd(false);
      setSelectedId(newNode.id);
      setRelativeTo(newNode.id);
      return;
    }

    const reference = treeNodes.find(node => node.id === relativeTo) || treeNodes[0];
    let gen = reference?.gen ?? DEFAULT_ROOT_GEN;
    if (rel === 'parent') gen -= 1;
    if (rel === 'grandparent') gen -= 2;
    if (rel === 'child') gen += 1;

    const sameGeneration = treeNodes.filter(node => node.gen === gen);
    const id = Math.max(0, ...treeNodes.map(node => node.id)) + 1;
    const newNode: TreeNode = {
      id,
      n: `${fn.trim()} ${ln.trim() || reference?.n.split(' ').slice(1).join(' ') || 'Doe'}`,
      b: parseInt(by) || new Date().getFullYear(),
        birthCountry: birthCountry||undefined,
      x: 110 + sameGeneration.length * (CARD_WIDTH + CARD_GAP),
      y: 0,
      gen,
    };

    const nextNodes = [...treeNodes, newNode];
    let nextLinks = links;
    if (reference) {
      nextLinks = [...links, rel === 'parent' || rel === 'grandparent' ? [id, reference.id] : [reference.id, id]];
      setLinks(nextLinks);
    }
    setTreeNodes(nextNodes);
    void persistTree(nextNodes, nextLinks);
    setFn('');
    setLn('');
    setBy('');setBirthCountry('');
    setShowAdd(false);
    setSelectedId(id);
    setRelativeTo(id);
  };

  const saveMember = async () => {
    if (!selectedMem || !editFn.trim()) return;
    const referenceId = editableRelatives.some(node => node.id === editRelativeTo) ? editRelativeTo : 0;
    const { node, reference } = buildNodeDraft(selectedMem.id, referenceId ? editRel : 'child', referenceId, editFn, editLn, editBy);
    const previous = getRelationMeta(selectedMem.id);
    const relationChanged = previous.referenceId !== referenceId || previous.relation !== editRel;
    const nextNodes = treeNodes.map(item => item.id === selectedMem.id
      ? { ...item, ...node, gen: relationChanged ? node.gen : item.gen } : item);
    let nextLinks = links;
    if (relationChanged) {
      const involves = (from: number, to: number, other: number) =>
        (from === selectedMem.id && to === other) || (to === selectedMem.id && from === other);
      nextLinks = links.filter(([from, to]) =>
        !involves(from, to, previous.referenceId) && !involves(from, to, referenceId));
      if (reference) {
        nextLinks.push(editRel === 'parent' || editRel === 'grandparent'
          ? [selectedMem.id, reference.id] : [reference.id, selectedMem.id]);
      }
    }
    setTreeNodes(nextNodes);
    setLinks(nextLinks);
    setSelectedId(node.id);
    if (await persistTree(nextNodes, nextLinks)) {
      showNotif(t('treeMemberUpdated',lang), '#00FFD1');
    }
  };

  const linkSelectedToCurrentUser = () => {
    if (!selectedMem || !session?.user.id) return;
    const nextNodes = treeNodes.map(node => {
      if (node.id === selectedMem.id) return { ...node, userId: session.user.id };
      if (node.userId === session.user.id) {
        const nextNode = { ...node };
        delete nextNode.userId;
        return nextNode;
      }
      return node;
    });
    setTreeNodes(nextNodes);
    void persistTree(nextNodes, links);
    showNotif(lang === 'fr' ? 'Membre lie a votre compte' : 'Member linked to your account', '#00FFD1');
  };

  const unlinkSelectedFromCurrentUser = () => {
    if (!selectedMem || !session?.user.id || selectedMem.userId !== session.user.id) return;
    const nextNodes = treeNodes.map(node => {
      if (node.id !== selectedMem.id) return node;
      const nextNode = { ...node };
      delete nextNode.userId;
      return nextNode;
    });
    setTreeNodes(nextNodes);
    void persistTree(nextNodes, links);
    showNotif(lang === 'fr' ? 'Membre dissocie de votre compte' : 'Member unlinked from your account', '#FFB347');
  };

  const deleteMember = () => {
    if (!selectedMem) return;
    const confirmed = window.confirm(lang === 'fr'
      ? `Supprimer ${selectedMem.n} de l'arbre ?`
      : `Remove ${selectedMem.n} from the tree?`);
    if (!confirmed) return;
    const nextNodes = treeNodes.filter(node => node.id !== selectedMem.id);
    const nextLinks = links.filter(([from, to]) => from !== selectedMem.id && to !== selectedMem.id);
    setTreeNodes(nextNodes);
    setLinks(nextLinks);
    setSelectedId(null);
    setRelativeTo(nextNodes[0]?.id || 0);
    void persistTree(nextNodes, nextLinks);
    showNotif(t('treeMemberRemoved',lang), '#FFB347');
  };

  const resetView = () => {
    clearFocus();
    setZoom(1);
    setGeneration('all');
    setQuery('');
    window.setTimeout(() => centerTree(), 0);
  };

  const centerTree = () => {
    const scroller = canvasScrollerRef.current;
    if (!scroller) return;
    scroller.scrollTo({
      left: Math.max(0, (scroller.scrollWidth - scroller.clientWidth) / 2),
      top: Math.max(0, (scroller.scrollHeight - scroller.clientHeight) / 2),
      behavior: 'smooth',
    });
  };

  const startPan = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button, input, select, textarea, a')) return;
    const scroller = canvasScrollerRef.current;
    if (!scroller) return;
    panRef.current = {
      active: true,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      scrollLeft: scroller.scrollLeft,
      scrollTop: scroller.scrollTop,
    };
    scroller.setPointerCapture(event.pointerId);
    setIsPanning(true);
    event.preventDefault();
  };

  const movePan = (event: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    const scroller = canvasScrollerRef.current;
    if (!pan.active || pan.pointerId !== event.pointerId || !scroller) return;
    scroller.scrollLeft = pan.scrollLeft - (event.clientX - pan.x);
    scroller.scrollTop = pan.scrollTop - (event.clientY - pan.y);
    event.preventDefault();
  };

  const handleWheelZoom = (event: React.WheelEvent<HTMLDivElement>) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    setZoom(value => Math.min(1.75, Math.max(0.42, value + (event.deltaY > 0 ? -0.08 : 0.08))));
  };

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    const scroller = canvasScrollerRef.current;
    if (event.touches.length === 1 && scroller) {
      const touch = event.touches[0];
      touchPanRef.current = {
        active: true,
        x: touch.clientX,
        y: touch.clientY,
        scrollLeft: scroller.scrollLeft,
        scrollTop: scroller.scrollTop,
        moved: false,
      };
      pinchRef.current.active = false;
      return;
    }
    if (event.touches.length === 2) {
      touchPanRef.current.active = false;
      const [a, b] = Array.from(event.touches);
      const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      pinchRef.current = { active: true, startDistance: distance, startZoom: zoom };
    }
  };

  const handleTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    const scroller = canvasScrollerRef.current;
    if (event.touches.length === 1 && touchPanRef.current.active && scroller) {
      const touch = event.touches[0];
      const dx = touch.clientX - touchPanRef.current.x;
      const dy = touch.clientY - touchPanRef.current.y;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
        touchPanRef.current.moved = true;
        suppressClickRef.current = true;
      }
      scroller.scrollLeft = touchPanRef.current.scrollLeft - dx;
      scroller.scrollTop = touchPanRef.current.scrollTop - dy;
      event.preventDefault();
      return;
    }
    if (event.touches.length === 2 && pinchRef.current.active) {
      const [a, b] = Array.from(event.touches);
      const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const ratio = distance / Math.max(pinchRef.current.startDistance, 1);
      setZoom(Math.min(1.9, Math.max(0.35, pinchRef.current.startZoom * ratio)));
      event.preventDefault();
    }
  };

  const handleTouchEnd = () => {
    pinchRef.current.active = false;
    touchPanRef.current.active = false;
    window.setTimeout(() => { suppressClickRef.current = false; }, 0);
  };

  const handleTreeClickCapture = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!suppressClickRef.current) return;
    event.preventDefault();
    event.stopPropagation();
  };

  const stopPan = (event: React.PointerEvent<HTMLDivElement>) => {
    if (panRef.current.pointerId !== event.pointerId) return;
    panRef.current.active = false;
    panRef.current.pointerId = -1;
    setIsPanning(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  if (!loaded) return <p role="status">{lang === 'fr' ? 'Connexion à l’arbre familial… Nouvelle tentative automatique.' : 'Connecting to the family tree… Retrying automatically.'}</p>;

  return (
    <section className="family-tree-screen" aria-labelledby="family-tree-title">
      <header className="interior-heading">
        <div>
          <h2 id="family-tree-title" className="font-display interior-title">{t('treeTitle', lang)}</h2>
          <p className="interior-subtitle">{t('treeSub', lang)}</p>
        </div>
        <div className="tree-count">
          <strong>{treeNodes.length}</strong> {t('membersCount', lang)}<br />
          {generationValues.length} {t('generationsCount', lang)}
        </div>
      </header>

      <div className="tree-search-row">
        <div style={{ position: 'relative', flex: '1 1 170px' }}>
          <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: 'rgba(239,246,255,0.3)' }} />
          <input type="search" aria-label={t('searchMember', lang)} className="form-input" value={query} onChange={event => setQuery(event.target.value)} placeholder={t('searchMember', lang)} style={{ paddingLeft: 32, minHeight: 36 }} />
        </div>
        <button type="button" className="btn-sec" onClick={() => setView(view === 'tree' ? 'list' : 'tree')} aria-pressed={view === 'list'} style={{ minHeight: 36, display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
          {view === 'tree' ? <List size={14} /> : <Network size={14} />} {view === 'tree' ? t('listView', lang) : t('treeView', lang)}
        </button>
      </div>

      <div className="tree-reference-bar" aria-live="polite">
        {focusMem ? <><span><Focus size={17} aria-hidden="true" /> <span>{t('treeReference',lang)} <strong>{focusMem.n}</strong></span></span>
          <button type="button" className="btn-sec" onClick={clearFocus}>{t('treeClearFocus',lang)}</button></> :
          <span><Focus size={17} aria-hidden="true" /> {t('treeFocusHint',lang)}</span>}
      </div>
      <div className="tree-generation-filters">
        {(['all', ...generationValues] as const).map(item => {
          const active = generation === item;
          return (
            <button key={item} type="button" className="btn-sec" onClick={() => setGeneration(item)} aria-pressed={active}>
              {item === 'all' ? t('allGenerations', lang) : generationLabel(item)}
            </button>
          );
        })}
      </div>

      {visibleNodes.length === 0 ? (
        <div className="glass-card tree-empty" role="status">
          <strong>{t(treeNodes.length ? 'treeNoResults' : 'treeEmpty', lang)}</strong>
          {treeNodes.length > 0 && <button type="button" className="btn-sec" onClick={() => { setQuery(''); setGeneration('all'); }}>{t('clear', lang)}</button>}
        </div>
      ) : view === 'tree' ? (
        <div ref={viewportRef} className="glass-card" style={{ padding: 0, overflow: 'hidden', marginTop: '0.75rem', position: 'relative' }}>
          <div className="tree-zoom-controls" role="group" aria-label={t('treeControls', lang)}>
            <button type="button" className="btn-sec" onClick={() => setZoom(value => Math.min(1.9, value + 0.12))} aria-label={t('zoomIn', lang)} title={t('zoomIn', lang)} disabled={zoom >= 1.9}><ZoomIn size={19} aria-hidden="true" /></button>
            <button type="button" className="btn-sec" onClick={() => setZoom(value => Math.max(0.35, value - 0.12))} aria-label={t('zoomOut', lang)} title={t('zoomOut', lang)} disabled={zoom <= 0.35}><ZoomOut size={19} aria-hidden="true" /></button>
            <output className="tree-zoom-value" aria-label={t('zoomLevel', lang)}>{Math.round(zoom * 100)}%</output>
            <button type="button" className="btn-sec" onClick={resetView} aria-label={t('treeReset', lang)} title={t('treeReset', lang)}><Focus size={19} aria-hidden="true" /></button>
            <button type="button" className="btn-sec" onClick={centerTree} aria-label={t('treeCenter', lang)} title={t('treeCenter', lang)}><Network size={19} aria-hidden="true" /></button>
            {document.fullscreenEnabled && <button type="button" className="btn-sec tree-fullscreen" onClick={() => void viewportRef.current?.requestFullscreen().catch(() => undefined)} aria-label={t('treeFullscreen', lang)} title={t('treeFullscreen', lang)}><Maximize2 size={19} aria-hidden="true" /></button>}
          </div>

          <div
            ref={canvasScrollerRef}
            className="tree-canvas-scroller"
            tabIndex={0} role="region" aria-label={t('treeTitle', lang)}
            data-testid="tree-pan-canvas"
            onPointerDown={startPan}
            onPointerMove={movePan}
            onPointerUp={stopPan}
            onPointerCancel={stopPan}
            onWheel={handleWheelZoom}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onClickCapture={handleTreeClickCapture}
            style={{
              overflow: 'auto',
              cursor: isPanning ? 'grabbing' : 'grab',
              userSelect: isPanning ? 'none' : undefined,
              touchAction: 'none',
            }}
          >
            <div style={{ width: layout.canvasWidth * zoom, height: layout.canvasHeight * zoom, position: 'relative', marginInline: 'auto', overflow: 'hidden' }}>
              <div style={{ width: layout.canvasWidth, height: layout.canvasHeight, transform: `scale(${zoom})`, transformOrigin: 'top left', transition: 'transform .2s ease', position: 'relative' }}>
                {generationValues.map((gen, row) => (
                  <div key={gen} className="tree-generation-row" data-reference={focusMem?.gen===gen} style={{top:CANVAS_PAD_Y+row*ROW_GAP-38}}>
                    <span>{generationLabel(gen)}</span>
                  </div>
                ))}
                <svg aria-hidden="true" viewBox={`0 0 ${layout.canvasWidth} ${layout.canvasHeight}`} width={layout.canvasWidth} height={layout.canvasHeight} style={{ display: 'block' }}>
                {links.map(([from, to], index) => {
                  const a = treeNodeMap.get(from);
                  const b = treeNodeMap.get(to);
                  if (!a || !b || !visibleIds.has(a.id) || !visibleIds.has(b.id)) return null;
                  const fromPos = layout.positions.get(a.id);
                  const toPos = layout.positions.get(b.id);
                  if (!fromPos || !toPos) return null;
                  if (a.gen === b.gen) {
                    const left = fromPos.x <= toPos.x ? fromPos : toPos;
                    const right = fromPos.x <= toPos.x ? toPos : fromPos;
                    const y = left.y + CARD_HEIGHT / 2;
                    return <line key={index} x1={left.x + CARD_WIDTH} y1={y} x2={right.x} y2={y} stroke="var(--tree-peer-line)" strokeWidth="1.6" strokeDasharray="5 4" strokeLinecap="round" />;
                  }
                  const upper = a.gen < b.gen ? fromPos : toPos;
                  const lower = a.gen < b.gen ? toPos : fromPos;
                  const startX = upper.x + CARD_WIDTH/2, endX = lower.x + CARD_WIDTH/2;
                  const startY = upper.y+CARD_HEIGHT, endY = lower.y;
                  const bend = startY + Math.min(ROW_GAP-CARD_HEIGHT,endY-startY)/2;
                  return <path key={index} d={'M '+startX+' '+startY+' V '+bend+' H '+endX+' V '+endY} fill="none" stroke="var(--tree-parent-line)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />;
                })}
                </svg>

                {visibleNodes.map(node => {
                  const color = genColor(node.gen);
                  const nodeMsgs = getNodeMsgs(node);
                  const active = focusId === node.id;
                  const pos = layout.positions.get(node.id) || { x: node.x, y: node.y };
                  return (
                  <button
                    type="button"
                    key={node.id}
                    className="tree-member-card" data-generation={Math.abs(node.gen) % GEN_COLORS.length}
                    aria-label={[node.n,node.b,generationLabel(node.gen),relationText(node),nodeMsgs.length ? nodeMsgs.length + ' ' + t('messages',lang) : ''].filter(Boolean).join(' ')}
                    aria-pressed={active}
                    title={node.n}
                    onClick={() => selectFocus(node.id)}
                    style={{
                      position: 'absolute', left: pos.x, top: pos.y, width: CARD_WIDTH, minHeight: CARD_HEIGHT,
                      cursor: 'pointer', padding: '0.55rem', textAlign: 'start',
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <span className="tree-member-avatar" style={{ width: 28, height: 28, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: `${color}18`, color, flexShrink: 0 }}><UserRound size={15} /></span>
                      <span style={{ minWidth: 0 }}>
                        <strong className="tree-member-name">{node.n}{' '}</strong>
                        <small className="tree-member-year">{' '}{node.b}{' '}</small>
                      </span>
                    </span>
                    {relationText(node) && <small className="tree-relative-label">{relationText(node)}</small>}
                    {nodeMsgs.length > 0 && <span className="tree-message-badge" aria-hidden="true">{' '}{nodeMsgs.length}</span>}
                  </button>
                );
                })}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '0.5rem', marginTop: '0.75rem' }}>
          {generationValues.map(gen => {
            const members = visibleNodes.filter(node => node.gen===gen);
            if(!members.length)return null;
            return <section className="tree-list-generation" key={gen} aria-label={generationLabel(gen)}><h3>{generationLabel(gen)}</h3>{members.map(node => (
            <button key={node.id} type="button" onClick={() => selectFocus(node.id)} aria-pressed={focusId===node.id} className="glass-card tree-list-member" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', cursor: 'pointer', color: '#EFF6FF' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <UserRound size={18} color={genColor(node.gen)} />
                <span><strong style={{ display: 'block', fontSize: '0.7rem' }}>{node.n}</strong><small style={{ color: 'rgba(239,246,255,0.35)' }}>{generationLabel(node.gen)} · {node.b}{relationText(node) && ' · '+relationText(node)}</small></span>
              </span>
              <span style={{ fontSize: '0.56rem', color: '#00FFD1' }}>{getNodeMsgs(node).length} {t('messages', lang)}</span>
            </button>
          ))}</section>})}
        </div>
      )}

      <button className="btn-primary" style={{ marginTop: '0.9rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem' }} onClick={() => setShowAdd(true)}>
        <Plus size={15} /> {t('addMember', lang).replace('+ ', '')}
      </button>

      {draft?.conflict && <p role="alert">
        {lang === 'fr' ? 'Arbre modifié par la famille. Copiez vos changements avant de continuer.' : 'Family version changed. Copy your changes before continuing.'}
        <button type="button" onClick={discard}>{t('reloadFamilyVersion',lang)}</button>
      </p>}
      {activeFamilyId && (
        <div style={{ marginTop: '0.45rem', fontSize: '0.56rem', color: cloudReady ? 'rgba(0,255,209,0.7)' : 'rgba(255,179,71,0.8)' }}>
          {cloudReady && !raw && online
            ? (lang === 'fr' ? "Arbre synchronisé avec votre famille" : 'Tree synced with your family')
            : (lang === 'fr' ? "Synchronisation de l'arbre en attente" : 'Tree sync pending')}
        </div>
      )}

      {showAdd && (
        <div className="glass-card tree-edit-panel" style={{ marginTop: '0.9rem', position: 'relative' }}>
          <button type="button" aria-label={t('close', lang)} onClick={() => setShowAdd(false)} style={{ position: 'absolute', right: 10, top: 10, border: 0, background: 'transparent', color: 'rgba(239,246,255,.4)', cursor: 'pointer' }}><X size={16} /></button>
          <div style={{ color: '#00FFD1', fontSize: '0.68rem', letterSpacing: '0.12em', marginBottom: '0.8rem' }}>{t('addMember', lang).replace('+ ', '')}</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
            <input type="text" className="form-input" aria-label={t('firstName', lang)} value={fn} onChange={event => setFn(event.target.value)} placeholder={t('firstName', lang)} />
            <input type="text" className="form-input" aria-label={t('lastName', lang)} value={ln} onChange={event => setLn(event.target.value)} placeholder={t('lastName', lang)} />
            <input type="number" className="form-input" aria-label={t('birthYear', lang)} value={by} onChange={event => setBy(event.target.value)} placeholder={t('birthYear', lang)} min="1850" max={new Date().getFullYear()} />
            <select className="form-select" aria-label={t('atlasBirthCountry',lang)} value={birthCountry} onChange={e=>setBirthCountry(e.target.value)}><option value="">{t('atlasBirthCountry',lang)}</option>{countries.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select>
            <select className="form-select" aria-label={t('relation', lang)} value={rel} onChange={event => setRel(event.target.value)}>
              {['parent', 'child', 'sibling', 'grandparent', 'partner'].map(relation => <option key={relation} value={relation}>{t(relation, lang)}</option>)}
            </select>
          </div>
          <label style={{ display: 'block', fontSize: '0.57rem', color: 'rgba(239,246,255,.35)', margin: '0.7rem 0 0.3rem' }}>{t('relativeTo', lang)}</label>
          <select className="form-select" aria-label={t('relativeTo', lang)} value={relativeTo} onChange={event => setRelativeTo(Number(event.target.value))}>
            {isDemoTree ? <option value={relativeTo}>{t('treeFirstRealMember',lang)}</option> : treeNodes.map(node => <option key={node.id} value={node.id}>{node.n}</option>)}
          </select>
          <button className="btn-primary" onClick={addMember}>{t('addToTree', lang)}</button>
        </div>
      )}

      {selectedMem && (
        <div className="glass-card tree-edit-panel" style={{ marginTop: '0.9rem', borderColor: `${genColor(selectedMem.gen)}55` }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', marginBottom: '0.7rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <span style={{ width: 38, height: 38, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: `${genColor(selectedMem.gen)}18`, color: genColor(selectedMem.gen) }}><UserRound size={19} /></span>
              <div><strong style={{ display: 'block', color: '#EFF6FF', fontSize: '0.75rem' }}>{selectedMem.n}</strong><small style={{ color: 'rgba(239,246,255,.35)' }}>{generationLabel(selectedMem.gen)} · {selectedMem.b}</small></div>
            </div>
            <button type="button" aria-label={t('close', lang)} onClick={() => setSelectedId(null)} style={{ border: 0, background: 'transparent', color: 'rgba(239,246,255,.4)', cursor: 'pointer' }}><X size={16} /></button>
          </div>
          <div style={{ color: '#00FFD1', fontSize: '0.62rem', letterSpacing: '0.12em', marginBottom: '0.6rem' }}>
            {t('editMemberLabel',lang)}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem', marginBottom: '0.8rem' }}>
            <label style={{ display: 'grid', gap: '0.28rem', color: 'rgba(239,246,255,.38)', fontSize: '0.52rem', letterSpacing: '0.08em' }}>
              {t('firstName', lang)}
              <input type="text" className="form-input" value={editFn} onChange={event => setEditFn(event.target.value)} />
            </label>
            <label style={{ display: 'grid', gap: '0.28rem', color: 'rgba(239,246,255,.38)', fontSize: '0.52rem', letterSpacing: '0.08em' }}>
              {t('lastName', lang)}
              <input type="text" className="form-input" value={editLn} onChange={event => setEditLn(event.target.value)} />
            </label>
            <label style={{ display: 'grid', gap: '0.28rem', color: 'rgba(239,246,255,.38)', fontSize: '0.52rem', letterSpacing: '0.08em' }}>
              {t('birthYear', lang)}
              <input type="number" className="form-input" value={editBy} onChange={event => setEditBy(event.target.value)} min="1850" max={new Date().getFullYear()} />
            </label>
            <label style={{display:'grid',gap:'.3rem',fontSize:'.75rem',color:'var(--text-muted)'}}>{t('atlasBirthCountry',lang)}<select className="form-select" value={editCountry} onChange={e=>setEditCountry(e.target.value)}><option value="">{t('atlasUnknown',lang)}</option>{countries.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
            <label style={{ display: 'grid', gap: '0.28rem', color: 'rgba(239,246,255,.38)', fontSize: '0.52rem', letterSpacing: '0.08em' }}>
              {t('relation', lang)}
              <select className="form-select" value={editRel} onChange={event => setEditRel(event.target.value)} disabled={!editableRelatives.length}>
                {['parent', 'child', 'sibling', 'grandparent', 'partner'].map(relation => <option key={relation} value={relation}>{t(relation, lang)}</option>)}
              </select>
            </label>
          </div>
          {editableRelatives.length ? (
            <label style={{ display: 'grid', gap: '0.28rem', fontSize: '0.57rem', color: 'rgba(239,246,255,.35)', margin: '0 0 0.3rem' }}>
              {t('relativeTo', lang)}
              <select className="form-select" value={editRelativeTo} onChange={event => setEditRelativeTo(Number(event.target.value))}>
                {editableRelatives.map(node => <option key={node.id} value={node.id}>{node.n}</option>)}
              </select>
            </label>
          ) : (
            <div style={{ padding: '0.55rem 0.65rem', borderRadius: 8, background: 'rgba(0,255,209,.035)', border: '1px solid rgba(0,255,209,.12)', color: 'rgba(239,246,255,.42)', fontSize: '0.58rem', lineHeight: 1.55 }}>
              {lang === 'fr' ? 'Ajoutez un autre membre pour créer un lien familial.' : 'Add another member to create a family relationship.'}
            </div>
          )}
          {session?.user.id && (
            <div style={{ marginTop: '0.75rem', padding: '0.6rem 0.7rem', borderRadius: 8, background: 'rgba(239,246,255,.035)', border: '1px solid rgba(239,246,255,.1)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
              <span style={{ color: 'rgba(239,246,255,.48)', fontSize: '0.56rem', lineHeight: 1.45 }}>
                {selectedMem.userId === session.user.id
                  ? (lang === 'fr' ? 'Ce membre est lie a votre compte.' : 'This member is linked to your account.')
                  : selectedMem.userId
                    ? (lang === 'fr' ? 'Ce membre est deja lie a un autre compte.' : 'This member is already linked to another account.')
                    : (lang === 'fr' ? 'Associer ce membre a votre compte.' : 'Link this member to your account.')}
              </span>
              {selectedMem.userId === session.user.id ? (
                <button type="button" className="btn-sec" onClick={unlinkSelectedFromCurrentUser}>
                  {t('treeUnlink',lang)}
                </button>
              ) : !selectedMem.userId ? (
                <button type="button" className="btn-sec" onClick={linkSelectedToCurrentUser}>
                  {t('treeLinkMe',lang)}
                </button>
              ) : null}
            </div>
          )}
          <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', margin: '0.8rem 0 0.2rem' }}>
            <button type="button" className="btn-primary" onClick={saveMember}>{t('saveMember', lang)}</button>
            <button type="button" className="btn-sec" onClick={deleteMember} style={{ borderColor: 'rgba(255,107,107,0.5)', color: '#FFB4B4' }}>{t('deleteMember', lang)}</button>
          </div>
          {getNodeMsgs(selectedMem).length ? getNodeMsgs(selectedMem).map(message => (
            <div key={message.id} style={{ padding: '0.7rem 0', borderTop: '1px solid rgba(0,255,209,0.13)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.56rem', color: '#00FFD1', marginBottom: '0.3rem' }}><MessageCircle size={12} /> {message.y}</div>
              <div style={{ fontSize: '0.65rem', lineHeight: 1.65, color: 'rgba(239,246,255,0.72)' }}>{message.text}</div>
              <MessageMedia message={message} lang={lang} />
            </div>
          )) : <div style={{ fontSize: '0.65rem', color: 'rgba(239,246,255,0.3)', paddingTop: '0.4rem' }}>{t('noMessages', lang)}</div>}
        </div>
      )}
    </section>
  );
}
