(() => {
  'use strict';

  const STORAGE_KEY = 'conduitcraft-v5-prototype-notebook';
  const THEME_KEY = 'conduitcraft-v5-prototype-theme';
  const NODE_WIDTH = 172;
  const NODE_HEIGHT = 108;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const narrowScreen = window.matchMedia('(max-width: 799px)');
  const compactScreen = window.matchMedia('(max-width: 1199px)');
  const byId = (id) => document.getElementById(id);
  const escapeText = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
  const icon = (name, extra = '') => `<svg class="icon ${extra}" aria-hidden="true"><use href="#i-${escapeText(name)}"/></svg>`;
  const clone = (value) => structuredClone(value);
  const initialData = {
    decisionOwner: '',
    pages: [
      {
        id: 'checkout', title: 'Checkout system', headline: 'Checkout, end to end.',
        description: 'From the first click to the confirmation email. One shared understanding.', kind: 'architecture',
        nodes: [
          { id: 'browser', name: 'The storefront', subtitle: 'Web & mobile', kind: 'browser', icon: 'browser', tone: 'blue', x: 32, y: 252, purpose: 'Where a fan finds their ticket and starts an order.', owner: 'Experience', status: 'Live', notes: 'The interface stays responsive while an order is processed.' },
          { id: 'gateway', name: 'API gateway', subtitle: 'The front door', kind: 'gateway', icon: 'gateway', tone: 'blue', x: 270, y: 252, purpose: 'One front door for authentication and request routing.', owner: 'Platform', status: 'Live', notes: 'The diagram represents request routing, not real rate or capacity measurements.' },
          { id: 'orders', name: 'Orders API', subtitle: 'Create · reserve · confirm', kind: 'service', icon: 'service', tone: 'blue', x: 508, y: 252, purpose: 'Turns a cart into an order. Coordinates payment, inventory, and the little details in between.', owner: 'Core platform', status: 'Live', runtime: 'Node.js / REST', notes: 'Publish OrderConfirmed only after the order has been committed.' },
          { id: 'cache', name: 'Seat cache', subtitle: 'Fast availability reads', kind: 'cache', icon: 'cache', tone: 'green', x: 508, y: 68, purpose: 'Keeps recently requested seat availability close to the request path.', owner: 'Core platform', status: 'Live', notes: 'Illustrative cache. Hit rates and throughput are not simulated in this prototype.' },
          { id: 'database', name: 'Orders database', subtitle: 'The source of truth', kind: 'database', icon: 'database', tone: 'green', x: 770, y: 252, purpose: 'Stores confirmed orders and inventory reservations. In this example it has one modeled replica.', owner: 'Data platform', status: 'Live', replicas: 1, notes: 'A real standby needs independent failure domains and a tested failover procedure.' },
          { id: 'payments', name: 'Payment provider', subtitle: 'Outside our boundary', kind: 'external', icon: 'card', tone: 'violet', x: 770, y: 68, purpose: 'An external payment processor. Its actual availability is not known by this notebook.', owner: 'Payments', status: 'External', notes: 'Document retry and reconciliation behavior before implementing the integration.' },
          { id: 'events', name: 'Order events', subtitle: 'Work that can wait', kind: 'queue', icon: 'queue', tone: 'amber', x: 508, y: 436, purpose: 'Separates order confirmation from downstream receipt delivery.', owner: 'Core platform', status: 'Live', notes: 'This asynchronous boundary prevents an email outage from blocking a completed order.' },
          { id: 'worker', name: 'Receipt worker', subtitle: 'A little reassurance', kind: 'service', icon: 'mail', tone: 'amber', x: 770, y: 436, purpose: 'Consumes confirmed-order events and sends the customer their receipt.', owner: 'Experience', status: 'Live', notes: 'Messages can wait while this worker is unavailable. Actual queue depth is not modeled here.' },
        ],
        edges: [
          { id: 'web-gateway', from: 'browser', to: 'gateway', tone: 'blue', label: 'HTTPS', latency: 18 },
          { id: 'gateway-orders', from: 'gateway', to: 'orders', tone: 'blue', label: 'REST', latency: 12 },
          { id: 'orders-database', from: 'orders', to: 'database', tone: 'green', label: 'SQL', latency: 24 },
          { id: 'orders-cache', from: 'orders', to: 'cache', tone: 'green', label: 'read', route: 'up', latency: 3 },
          { id: 'cache-database', from: 'cache', to: 'database', tone: 'green', label: 'cache miss', route: 'cache-store', latency: 24 },
          { id: 'orders-payments', from: 'orders', to: 'payments', tone: 'violet', label: 'authorize', route: 'payment', latency: null },
          { id: 'orders-events', from: 'orders', to: 'events', tone: 'amber', label: 'publish', route: 'down', async: true },
          { id: 'events-worker', from: 'events', to: 'worker', tone: 'amber', label: 'deliver', async: true },
        ],
      },
      {
        id: 'regions', title: 'Regional failover', headline: 'A second way forward.',
        description: 'One entry point. Two regions. Make the fallback explicit before you need it.', kind: 'architecture',
        nodes: [
          { id: 'router', name: 'Global gateway', subtitle: 'A single entry point', kind: 'gateway', icon: 'globe', tone: 'blue', x: 85, y: 252, purpose: 'Routes a request to the chosen region. This is an illustrative topology, not live infrastructure.', owner: 'Platform', status: 'Live' },
          { id: 'europe', name: 'Europe', subtitle: 'Primary region', kind: 'service', icon: 'service', tone: 'blue', x: 415, y: 115, purpose: 'The preferred region in this example.', owner: 'Platform', status: 'Live' },
          { id: 'america', name: 'North America', subtitle: 'Fallback region', kind: 'service', icon: 'service', tone: 'violet', x: 415, y: 405, purpose: 'An alternative request path. Data consistency and capacity need a separate real-world design.', owner: 'Platform', status: 'Planned' },
          { id: 'regional-store', name: 'Order store', subtitle: 'Replicated in the model', kind: 'database', icon: 'database', tone: 'green', x: 770, y: 252, replicas: 2, purpose: 'A simplified shared store. Two modeled replicas are not proof of operational resilience.', owner: 'Data platform', status: 'Live' },
        ],
        edges: [
          { id: 'primary-region', from: 'router', to: 'europe', tone: 'blue', label: 'primary', latency: 24 },
          { id: 'fallback-region', from: 'router', to: 'america', tone: 'violet', label: 'fallback', latency: 90 },
          { id: 'europe-store', from: 'europe', to: 'regional-store', tone: 'green', label: 'read / write', latency: 12 },
          { id: 'america-store', from: 'america', to: 'regional-store', tone: 'green', label: 'read / write', latency: 15 },
        ],
      },
      {
        id: 'refund', title: 'Refund flow', headline: 'Every decision has a next step.',
        description: 'A small process with a clear question. Walk the happy path, or take the other turn.', kind: 'flowchart',
        nodes: [
          { id: 'start', name: 'Request received', subtitle: 'A customer asks for a refund', kind: 'terminal', icon: 'play', tone: 'green', x: 40, y: 252, purpose: 'The beginning of this illustrative refund process.', owner: 'Support', status: 'Planned' },
          { id: 'lookup', name: 'Find the order', subtitle: 'Verify the purchase', kind: 'service', icon: 'search', tone: 'blue', x: 280, y: 252, purpose: 'Look up the order and collect the information needed for the decision.', owner: 'Support', status: 'Planned' },
          { id: 'eligible', name: 'Eligible for refund?', subtitle: 'Apply the stated policy', kind: 'decision', icon: 'flow', tone: 'violet', x: 525, y: 252, purpose: 'A manual choice in this prototype. It does not evaluate a real refund policy.', owner: 'Payments', status: 'Planned' },
          { id: 'approve', name: 'Issue the refund', subtitle: 'Yes · close the loop', kind: 'terminal', icon: 'check', tone: 'green', x: 790, y: 95, purpose: 'Confirm the refund and notify the customer.', owner: 'Payments', status: 'Planned' },
          { id: 'decline', name: 'Explain the outcome', subtitle: 'No · offer a next step', kind: 'terminal', icon: 'mail', tone: 'amber', x: 790, y: 420, purpose: 'Explain why this order is not eligible and provide a support route.', owner: 'Support', status: 'Planned' },
        ],
        edges: [
          { id: 'start-lookup', from: 'start', to: 'lookup', tone: 'blue', label: 'look up' },
          { id: 'lookup-eligible', from: 'lookup', to: 'eligible', tone: 'blue', label: 'check' },
          { id: 'eligible-approve', from: 'eligible', to: 'approve', tone: 'green', label: 'Yes' },
          { id: 'eligible-decline', from: 'eligible', to: 'decline', tone: 'amber', label: 'No' },
        ],
      },
    ],
  };

  const state = {
    data: clone(initialData), pageId: 'checkout', lens: 'design', selectedId: 'orders', selectedEdgeId: null,
    panelTab: 'details', panelOpen: !narrowScreen.matches, scope: 'all', resultIndex: 0, resultActions: [],
    camera: { scale: 1, panX: 0, panY: 0 }, cameras: new Map(), history: [], snapshots: [],
    routeId: 'order', step: 0, playing: false, timer: null, failure: null, previewFailure: null,
    reviewId: null, fixPreview: false, connecting: false, connectSource: null, legendTone: null,
    presenting: false, scene: 0, presentationReturn: null, walkPath: [],
  };

  let toastTimer;
  let pointerGesture = null;
  let resizeFrame = null;
  let draftChain = null;
  const dialogOpeners = new WeakMap();
  const currentPage = () => state.data.pages.find((page) => page.id === state.pageId) || state.data.pages[0];
  const selectedNode = () => currentPage().nodes.find((node) => node.id === state.selectedId);
  const nodeById = (id) => currentPage().nodes.find((node) => node.id === id);
  const pageIcon = (page) => page.kind === 'flowchart' ? 'flow' : page.id === 'regions' ? 'globe' : 'layers';
  const dialogs = () => [...document.querySelectorAll('dialog[open]')];

  function validData(data) {
    const tones = ['blue', 'green', 'amber', 'violet', 'rose'];
    const kinds = ['browser', 'gateway', 'service', 'database', 'cache', 'external', 'queue', 'terminal', 'decision'];
    return data && Array.isArray(data.pages) && data.pages.length > 0 && data.pages.length <= 32
      && data.pages.every((page) => typeof page.id === 'string' && typeof page.title === 'string'
        && ['architecture', 'flowchart'].includes(page.kind)
        && Array.isArray(page.nodes) && page.nodes.length <= 200 && Array.isArray(page.edges) && page.edges.length <= 1000
        && page.nodes.every((node) => typeof node.id === 'string' && typeof node.name === 'string'
          && kinds.includes(node.kind) && tones.includes(node.tone) && Number.isFinite(node.x) && Number.isFinite(node.y))
        && page.edges.every((edge) => typeof edge.id === 'string' && tones.includes(edge.tone) && page.nodes.some((node) => node.id === edge.from)
          && page.nodes.some((node) => node.id === edge.to)));
  }

  function restoreLocal() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved?.version === 1 && validData(saved.data)) {
        state.data = saved.data;
        state.snapshots = Array.isArray(saved.snapshots) ? saved.snapshots.filter((snapshot) => validData(snapshot.data)).slice(0, 10) : [];
        if (!currentPage().nodes.some((node) => node.id === 'orders')) state.selectedId = currentPage().nodes[0]?.id || null;
        byId('save-status').textContent = 'Saved in this browser';
      }
      const storedTheme = localStorage.getItem(THEME_KEY);
      if (storedTheme === 'dark') document.documentElement.dataset.theme = 'dark';
    } catch {
      byId('save-status').textContent = 'Session only';
    }
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, data: state.data, snapshots: state.snapshots }));
      byId('save-status').textContent = 'Saved in this browser';
      byId('save-status').title = 'Prototype data only. The production app and your real diagrams are unchanged.';
      byId('save-dot').style.background = '';
      return true;
    } catch {
      byId('save-status').textContent = 'Not saved — export a copy';
      byId('save-dot').style.background = 'var(--rose)';
      toast('Browser storage is unavailable. Export your prototype notebook to keep a copy.', 'Export', 'share');
      return false;
    }
  }

  function snapshotForUndo() {
    return { data: clone(state.data), pageId: state.pageId, selectedId: state.selectedId };
  }

  function commit(change, message, preserveInspector = false) {
    state.history.push(snapshotForUndo());
    if (state.history.length > 30) state.history.shift();
    change();
    const saved = persist();
    if (preserveInspector) {
      renderNavigation();
      renderStage();
      renderDock();
      byId('review-count').textContent = String(findings().length);
    } else render();
    if (message && saved) toast(message, 'Undo', 'undo');
  }

  function undo() {
    const previous = state.history.pop();
    if (!previous) return toast('No changes to undo yet.');
    stopPlayback();
    state.data = previous.data;
    state.pageId = previous.pageId;
    state.selectedId = previous.selectedId;
    state.selectedEdgeId = null;
    state.failure = null;
    state.previewFailure = null;
    state.reviewId = null;
    state.fixPreview = false;
    persist();
    render();
    fitDiagram();
    toast('Change undone.');
  }

  function toast(message, actionLabel, action) {
    clearTimeout(toastTimer);
    byId('toast').innerHTML = `${icon('check')}<span>${escapeText(message)}</span>${action ? `<button data-action="${escapeText(action)}">${escapeText(actionLabel)}</button>` : ''}`;
    byId('toast').hidden = false;
    toastTimer = setTimeout(() => { byId('toast').hidden = true; }, action ? 9000 : 4500);
  }

  function announce(message) { byId('announcer').textContent = message; }

  function setTheme() {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(THEME_KEY, next); } catch { }
    syncThemeButton();
  }

  function syncThemeButton() {
    const dark = document.documentElement.dataset.theme === 'dark';
    byId('theme-button').innerHTML = icon(dark ? 'sun' : 'moon');
    byId('theme-button').setAttribute('aria-label', `Switch to ${dark ? 'light' : 'dark'} theme`);
  }

  function closeDialog(dialog) {
    dialog.close();
    const opener = dialogOpeners.get(dialog);
    if (opener?.isConnected && opener.getClientRects().length && !opener.closest('dialog:not([open])')) opener.focus({ preventScroll: true });
    else byId('stage-viewport').focus({ preventScroll: true });
  }

  function closeDialogs() { dialogs().forEach(closeDialog); }

  function showDialog(id) {
    closeDialogs();
    const dialog = byId(id);
    const activeElement = document.activeElement;
    dialogOpeners.set(dialog, activeElement && activeElement !== document.body ? activeElement : byId('stage-viewport'));
    dialog.showModal();
  }

  function setPanel(open) {
    state.panelOpen = open;
    byId('app-shell').classList.toggle('panel-closed', !open);
    if (!open) {
      const selectedButton = document.querySelector(`[data-node="${CSS.escape(state.selectedId || '')}"]`);
      (selectedButton || byId('stage-viewport')).focus({ preventScroll: true });
    }
  }

  function selectNode(id) {
    const node = nodeById(id);
    if (!node) return;
    if (state.connecting) {
      if (!state.connectSource) {
        state.connectSource = id;
        state.selectedId = id;
        renderStage();
        renderDock();
        announce(`Connect from ${node.name}. Choose the destination.`);
        return;
      }
      if (state.connectSource === id) return toast('Choose a different component to connect to.');
      const fromId = state.connectSource;
      if (currentPage().edges.some((edge) => edge.from === fromId && edge.to === id)) return toast('These components are already connected.');
      commit(() => {
        currentPage().edges.push({ id: `edge-${crypto.randomUUID()}`, from: fromId, to: id, tone: 'blue', label: 'request' });
        state.connecting = false;
        state.connectSource = null;
      }, 'Connection created.');
      return;
    }
    state.selectedId = id;
    state.selectedEdgeId = null;
    state.panelTab = 'details';
    state.previewFailure = null;
    if (state.lens === 'review') state.reviewId = findings().find((finding) => finding.target === id)?.id || null;
    setPanel(true);
    render();
    announce(`${node.name} selected. ${node.purpose || node.subtitle || ''}`);
  }

  function selectEdge(id) {
    state.selectedEdgeId = id;
    state.selectedId = null;
    state.panelTab = 'details';
    setPanel(true);
    renderSidecar();
    renderStage();
  }

  function switchPage(id) {
    if (!state.data.pages.some((page) => page.id === id)) return;
    if (state.presenting) exitPresentation();
    closeDialogs();
    stopPlayback();
    state.cameras.set(state.pageId, { ...state.camera });
    state.pageId = id;
    state.lens = 'design';
    state.selectedId = currentPage().nodes.find((node) => node.id === 'orders')?.id || null;
    state.selectedEdgeId = null;
    state.panelTab = 'details';
    state.panelOpen = !narrowScreen.matches && Boolean(state.selectedId);
    state.failure = null;
    state.previewFailure = null;
    state.reviewId = null;
    state.fixPreview = false;
    state.connecting = false;
    state.connectSource = null;
    state.step = 0;
    state.walkPath = [];
    byId('app-shell').classList.remove('nav-open');
    render();
    requestAnimationFrame(() => {
      if (state.cameras.has(id)) { state.camera = { ...state.cameras.get(id) }; applyCamera(); }
      else fitDiagram();
    });
    announce(`Opened ${currentPage().title}.`);
  }

  function setLens(lens) {
    if (state.presenting) exitPresentation();
    stopPlayback();
    state.lens = lens;
    state.selectedEdgeId = null;
    state.previewFailure = null;
    state.failure = null;
    state.fixPreview = false;
    state.reviewId = null;
    state.connecting = false;
    state.connectSource = null;
    state.step = 0;
    if (lens === 'traffic' && currentPage().kind === 'flowchart') state.walkPath = [currentPage().nodes[0]?.id].filter(Boolean);
    state.panelOpen = lens !== 'design' || Boolean(state.selectedId && !narrowScreen.matches);
    render();
    announce(`${lens === 'traffic' && currentPage().kind === 'flowchart' ? 'Walkthrough' : lens} view.`);
  }

  function render() {
    const page = currentPage();
    document.body.dataset.lens = state.lens;
    document.body.dataset.kind = page.kind;
    byId('app-shell').classList.toggle('panel-closed', !state.panelOpen);
    byId('breadcrumb-page').textContent = page.title;
    byId('canvas-title').textContent = page.headline || page.title;
    byId('canvas-subtitle').textContent = page.description || 'A new space to put the pieces together.';
    byId('canvas-count').textContent = `${page.nodes.length} components · ${page.edges.length} connections`;
    byId('canvas-count').nextElementSibling.nextElementSibling.innerHTML = `<span class="small-dot"></span>${page.kind === 'flowchart' ? 'Flowchart' : 'Architecture'}`;
    byId('traffic-label').textContent = page.kind === 'flowchart' ? 'Walk' : 'Traffic';
    byId('review-count').textContent = String(findings().length);
    document.querySelectorAll('button[data-lens]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.lens === state.lens)));
    renderNavigation();
    renderStage();
    renderDock();
    renderSidecar();
    syncThemeButton();
  }

  function renderNavigation() {
    const page = currentPage();
    byId('navigator-pages').innerHTML = state.data.pages.map((item) => `<button class="nav-page ${item.id === page.id ? 'active' : ''}" data-page="${escapeText(item.id)}" ${item.id === page.id ? 'aria-current="page"' : ''}>${icon(pageIcon(item))}<span>${escapeText(item.title)}</span><span class="page-count">${item.nodes.length}</span></button>`).join('');
    byId('outline-count').textContent = String(page.nodes.length);
    byId('outline').innerHTML = page.nodes.map((node) => `<button class="${escapeText(node.tone)} ${node.id === state.selectedId ? 'active' : ''}" data-node="${escapeText(node.id)}" aria-label="Find ${escapeText(node.name)}">${icon(node.icon || 'node')}<span>${escapeText(node.name)}</span></button>`).join('') || '<span class="eyebrow">Your first idea goes here.</span>';
    byId('page-tabs').innerHTML = state.data.pages.map((item) => `<button class="page-tab" role="tab" aria-selected="${item.id === page.id}" tabindex="${item.id === page.id ? '0' : '-1'}" data-page="${escapeText(item.id)}">${icon(pageIcon(item))}${escapeText(item.title)}</button>`).join('');
    byId('snapshot-count').textContent = String(state.snapshots.length);
  }

  function worldSize() {
    return { width: Math.max(1000, ...currentPage().nodes.map((node) => node.x + NODE_WIDTH + 35)), height: Math.max(600, ...currentPage().nodes.map((node) => node.y + NODE_HEIGHT + 35)) };
  }

  function applyCamera() {
    byId('stage-world').style.transform = `translate(${state.camera.panX}px, ${state.camera.panY}px) scale(${state.camera.scale})`;
    byId('zoom-readout').textContent = `${Math.round(state.camera.scale * 100)}%`;
    byId('zoom-readout').setAttribute('aria-label', `${Math.round(state.camera.scale * 100)}%, reset zoom to 100 percent`);
  }

  function fitDiagram() {
    const viewport = byId('stage-viewport');
    const size = worldSize();
    const scale = Math.max(.2, Math.min((viewport.clientWidth - 20) / size.width, (viewport.clientHeight - 12) / size.height, 1.35));
    state.camera = { scale, panX: (viewport.clientWidth - size.width * scale) / 2, panY: (viewport.clientHeight - size.height * scale) / 2 };
    applyCamera();
  }

  function zoomBy(factor, point) {
    const viewport = byId('stage-viewport');
    const origin = point || { x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 };
    const oldScale = state.camera.scale;
    const nextScale = Math.min(2, Math.max(.2, oldScale * factor));
    state.camera.panX = origin.x - (origin.x - state.camera.panX) * nextScale / oldScale;
    state.camera.panY = origin.y - (origin.y - state.camera.panY) * nextScale / oldScale;
    state.camera.scale = nextScale;
    applyCamera();
  }

  function roundedPath(points) {
    let path = `M ${points[0][0]} ${points[0][1]}`;
    for (let index = 1; index < points.length - 1; index++) {
      const previous = points[index - 1];
      const corner = points[index];
      const next = points[index + 1];
      const beforeLength = Math.hypot(corner[0] - previous[0], corner[1] - previous[1]);
      const afterLength = Math.hypot(next[0] - corner[0], next[1] - corner[1]);
      if (!beforeLength || !afterLength) continue;
      const radius = Math.min(13, beforeLength / 2, afterLength / 2);
      const entry = [corner[0] - (corner[0] - previous[0]) * radius / beforeLength, corner[1] - (corner[1] - previous[1]) * radius / beforeLength];
      const exit = [corner[0] + (next[0] - corner[0]) * radius / afterLength, corner[1] + (next[1] - corner[1]) * radius / afterLength];
      path += ` L ${entry[0]} ${entry[1]} Q ${corner[0]} ${corner[1]} ${exit[0]} ${exit[1]}`;
    }
    const last = points[points.length - 1];
    return `${path} L ${last[0]} ${last[1]}`;
  }

  function edgeGeometry(edge, page = currentPage()) {
    const source = page.nodes.find((node) => node.id === edge.from);
    const target = page.nodes.find((node) => node.id === edge.to);
    if (!source || !target) return null;
    const sourceCenter = [source.x + NODE_WIDTH / 2, source.y + NODE_HEIGHT / 2];
    const targetCenter = [target.x + NODE_WIDTH / 2, target.y + NODE_HEIGHT / 2];
    let points;
    if (edge.route === 'up') points = [[source.x + 50, source.y], [source.x + 50, (source.y + target.y + NODE_HEIGHT) / 2], [target.x + 50, (source.y + target.y + NODE_HEIGHT) / 2], [target.x + 50, target.y + NODE_HEIGHT]];
    else if (edge.route === 'down') points = [[sourceCenter[0], source.y + NODE_HEIGHT], [sourceCenter[0], target.y]];
    else if (edge.route === 'cache-store') points = [[source.x + NODE_WIDTH, sourceCenter[1]], [source.x + NODE_WIDTH + 35, sourceCenter[1]], [source.x + NODE_WIDTH + 35, target.y - 28], [targetCenter[0], target.y - 28], [targetCenter[0], target.y]];
    else if (edge.route === 'payment') points = [[source.x + 120, source.y], [source.x + 120, source.y - 50], [target.x - 24, source.y - 50], [target.x - 24, targetCenter[1]], [target.x, targetCenter[1]]];
    else {
      const fromRight = source.x + NODE_WIDTH;
      const toLeft = target.x;
      const middle = (fromRight + toLeft) / 2;
      points = Math.abs(sourceCenter[1] - targetCenter[1]) < 2
        ? [[fromRight, sourceCenter[1]], [toLeft, targetCenter[1]]]
        : [[fromRight, sourceCenter[1]], [middle, sourceCenter[1]], [middle, targetCenter[1]], [toLeft, targetCenter[1]]];
    }
    const middleIndex = Math.floor((points.length - 1) / 2);
    const middleStart = points[middleIndex];
    const middleEnd = points[middleIndex + 1];
    return { path: roundedPath(points), start: points[0], label: [(middleStart[0] + middleEnd[0]) / 2, (middleStart[1] + middleEnd[1]) / 2 - 11] };
  }

  function activeRoute() {
    const page = currentPage();
    if (page.kind === 'flowchart') return state.walkPath;
    if (page.id === 'checkout') return state.routeId === 'receipt' ? ['browser', 'gateway', 'orders', 'events', 'worker'] : ['browser', 'gateway', 'orders', 'database'];
    if (page.id === 'regions') return ['router', 'europe', 'regional-store'];
    if (!page.nodes.length) return [];
    const path = [page.nodes[0].id];
    for (let stepIndex = 0; stepIndex < 20; stepIndex++) {
      const edge = page.edges.find((candidate) => candidate.from === path[path.length - 1] && !path.includes(candidate.to));
      if (!edge) break;
      path.push(edge.to);
    }
    return path;
  }

  function activeRouteEdges() {
    const route = activeRoute();
    return route.slice(1).map((target, index) => currentPage().edges.find((edge) => edge.from === route[index] && edge.to === target)?.id).filter(Boolean);
  }

  function failureImpact(id = state.previewFailure || state.failure) {
    if (!id) return { affected: [], delayed: [], explanation: '' };
    if (currentPage().id === 'checkout') {
      if (id === 'database') return { affected: ['orders'], delayed: ['events', 'worker'], explanation: 'Orders cannot be committed. No confirmation event is published, so receipt delivery waits. This illustrates a dependency, not measured downtime.' };
      if (id === 'worker') return { affected: [], delayed: ['worker'], explanation: 'Order confirmation still completes. Receipt messages wait at the asynchronous boundary until the worker returns.' };
      if (id === 'payments') return { affected: ['orders'], delayed: ['events', 'worker'], explanation: 'Payment authorization is unavailable in this illustrative route. Orders awaiting payment cannot complete; receipts are not published.' };
    }
    const visited = new Set([id]);
    const pending = [id];
    while (pending.length) {
      const source = pending.shift();
      currentPage().edges.filter((edge) => edge.from === source).forEach((edge) => {
        if (!visited.has(edge.to)) { visited.add(edge.to); pending.push(edge.to); }
      });
    }
    return { affected: [...visited].filter((target) => target !== id), delayed: [], explanation: 'These components sit downstream of the selected component. This simplified example does not resolve replicas, alternative routes, or actual operational availability.' };
  }

  function renderStage() {
    const page = currentPage();
    const size = worldSize();
    const route = state.lens === 'traffic' || state.presenting && state.scene > 0 ? activeRoute() : [];
    const failureId = state.previewFailure || state.failure;
    const impact = failureImpact();
    const issues = state.lens === 'review' ? findings().map((finding) => finding.target) : [];
    byId('stage-world').style.width = `${size.width}px`;
    byId('stage-world').style.height = `${size.height}px`;
    byId('wires-layer').setAttribute('viewBox', `0 0 ${size.width} ${size.height}`);
    byId('empty-canvas').hidden = page.nodes.length > 0;
    byId('map-legend').hidden = page.kind === 'flowchart' || page.nodes.length === 0;
    byId('zones-layer').innerHTML = page.kind === 'flowchart' || !page.nodes.length ? '' : [
      { x: 8, width: 207, number: '01', name: 'EXPERIENCE' },
      { x: 243, width: 487, number: '02', name: page.id === 'regions' ? 'REGIONS' : 'ORCHESTRATION' },
      { x: 752, width: 240, number: '03', name: 'DEPENDENCIES' },
    ].map((zone) => `<div class="zone" style="left:${zone.x}px;width:${zone.width}px"><div class="zone-heading"><span>${zone.number}</span>${zone.name}</div></div>`).join('');
    byId('nodes-layer').innerHTML = page.nodes.map((node) => {
      const failed = node.id === failureId;
      const delayed = impact.delayed.includes(node.id);
      const affected = impact.affected.includes(node.id);
      const classes = ['node', node.tone, `kind-${node.kind}`, node.id === state.selectedId && !state.presenting ? 'selected' : '', route.includes(node.id) ? 'route-node' : '', route[state.step] === node.id ? 'current-node' : '', failed ? 'failed' : '', delayed || affected ? 'impacted' : '', issues.includes(node.id) ? 'issue-node' : '', state.legendTone && state.legendTone !== node.tone ? 'dimmed' : ''].filter(Boolean).join(' ');
      const subtitle = failed ? `${state.previewFailure ? 'Preview' : 'Rehearsal'} · unavailable` : delayed ? 'Modeled consequence · delayed' : affected ? 'Modeled consequence · blocked' : node.subtitle || 'A new component';
      const kinds = { browser: 'CLIENT', gateway: 'GATEWAY', service: 'SERVICE', database: 'DATA STORE', cache: 'CACHE', external: 'EXTERNAL', queue: 'ASYNC', terminal: 'STEP', decision: 'DECISION' };
      return `<button class="${escapeText(classes)}" style="left:${node.x}px;top:${node.y}px" id="node-${escapeText(node.id)}" data-node="${escapeText(node.id)}" aria-pressed="${state.selectedId === node.id}"><span class="node-head"><span class="node-kind-icon">${icon(failed ? 'alert' : node.icon || 'node')}</span><span class="node-kicker">${kinds[node.kind] || 'COMPONENT'}</span></span><strong class="node-name">${escapeText(node.name)}</strong><span class="node-subtitle">${escapeText(subtitle)}</span><span class="node-port"></span></button>`;
    }).join('');
    renderWires();
    applyCamera();
  }

  function renderWires() {
    const routeEdges = activeRouteEdges();
    const showRoute = state.lens === 'traffic' || state.presenting && state.scene > 0;
    const failureId = state.previewFailure || state.failure;
    const markers = ['blue', 'green', 'amber', 'violet', 'rose'].map((tone) => `<marker id="arrow-${tone}" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M1 1 6 3.5 1 6" fill="none" stroke="var(--${tone})" stroke-width="1.1" stroke-linejoin="round"/></marker>`).join('');
    byId('wires-layer').innerHTML = `<defs>${markers}</defs>` + currentPage().edges.map((edge) => {
      const geometry = edgeGeometry(edge);
      if (!geometry) return '';
      const onRoute = showRoute && routeEdges.includes(edge.id);
      const active = showRoute && routeEdges[Math.max(0, state.step - 1)] === edge.id;
      const failed = edge.to === failureId || edge.from === failureId;
      const muted = showRoute && !onRoute || state.legendTone && edge.tone !== state.legendTone;
      const labelWidth = Math.max(30, (edge.label || '').length * 6.2 + 12);
      return `<g class="wire ${edge.tone} ${edge.async ? 'async' : ''} ${onRoute ? 'route-wire' : ''} ${muted ? 'muted-wire' : ''} ${failed ? 'failed-wire' : ''}" tabindex="0" role="button" data-edge="${escapeText(edge.id)}" aria-label="${escapeText(nodeById(edge.from)?.name)} to ${escapeText(nodeById(edge.to)?.name)}: ${escapeText(edge.label || 'connection')}"><path class="wire-hit" d="${geometry.path}"/><path class="wire-casing" d="${geometry.path}"/><path class="wire-line" d="${geometry.path}" marker-end="url(#arrow-${edge.tone})"/><circle class="wire-start" cx="${geometry.start[0]}" cy="${geometry.start[1]}" r="2.5"/>${edge.label ? `<g class="wire-label" transform="translate(${geometry.label[0]} ${geometry.label[1]})"><rect x="${-labelWidth / 2}" y="-9" width="${labelWidth}" height="17" rx="4"/><text y="3">${escapeText(edge.label)}</text></g>` : ''}${active && state.playing && !reducedMotion.matches && !failureId ? `<circle class="packet" r="4"><animateMotion dur="1.2s" repeatCount="indefinite" path="${geometry.path}"/></circle>` : ''}</g>`;
    }).join('');
  }

  function renderDock() {
    const dock = byId('task-dock');
    const hint = byId('task-hint');
    if (state.lens === 'design') {
      hint.innerHTML = state.connecting ? `Select ${state.connectSource ? 'the destination' : 'a starting component'}. <kbd>esc</kbd> to cancel` : 'A thought, a component, a whole system. Start with <kbd>/</kbd>';
      dock.innerHTML = `<button class="dock-button ${!state.connecting ? 'active' : ''}" data-action="select-tool" aria-label="Select tool" title="Select">${icon('pointer')}</button><button class="dock-button ${state.connecting ? 'active' : ''}" data-action="connect" aria-label="Connect components" title="Connect two components">${icon('connect')}</button><button class="dock-button" data-action="add-note" aria-label="Edit selected component note" title="Add a note">${icon('note')}</button><span class="dock-divider"></span><button class="dock-button" data-action="arrange" aria-label="Preview a tidy layout" title="Arrange">${icon('arrange')}</button><button class="dock-button" data-action="undo" aria-label="Undo last change" title="Undo" ${state.history.length ? '' : 'disabled'}>${icon('undo')}</button><span class="dock-divider"></span><button class="dock-button add-button" data-action="add">${icon('plus')}Add something<kbd>/</kbd></button>`;
    } else if (state.lens === 'traffic' && currentPage().kind === 'flowchart') {
      const current = nodeById(state.walkPath.at(-1));
      hint.textContent = current ? `Walking the path · ${current.name}` : 'Start with a step, then choose what happens next.';
      dock.innerHTML = `<button class="dock-button" data-action="walk-back" aria-label="Previous step" ${state.walkPath.length > 1 ? '' : 'disabled'}>${icon('back')}</button><span class="traffic-dock-label">${state.walkPath.length ? `Step ${state.walkPath.length}` : 'Start here'}</span><button class="dock-button add-button" data-action="walk-next">${icon('play')}Next step</button><span class="dock-divider"></span><button class="dock-button" data-action="walk-reset" aria-label="Restart walkthrough">${icon('history')}</button>`;
    } else if (state.lens === 'traffic') {
      const route = activeRoute();
      hint.innerHTML = `<div class="route-strip" aria-label="Scenario steps">${route.map((id, index) => `${index ? icon('chevron') : ''}<button data-step="${index}" class="${index === state.step ? 'active' : ''}" aria-label="Go to step ${index + 1}: ${escapeText(nodeById(id)?.name)}">${escapeText(nodeById(id)?.name?.replace('Orders database', 'Database').replace('The storefront', 'Storefront'))}</button>`).join('')}</div>`;
      dock.innerHTML = `<button class="dock-button" data-action="step-back" aria-label="Previous step" ${state.step <= 0 ? 'disabled' : ''}>${icon('back')}</button><button class="dock-button active" data-action="play" aria-label="${state.playing ? 'Pause' : 'Play'} scenario" ${route.length ? '' : 'disabled'}>${icon(state.playing ? 'pause' : 'play')}</button><button class="dock-button" data-action="step-next" aria-label="Next step" ${state.step >= route.length - 1 ? 'disabled' : ''}>${icon('chevron')}</button><span class="traffic-dock-label">${Math.min(state.step + 1, route.length)} / ${route.length}</span><span class="dock-divider"></span><button class="dock-button" data-action="${state.failure ? 'restore-failure' : 'preview-failure'}">${icon(state.failure ? 'history' : 'alert')}<span>${state.failure ? 'Restore all' : 'Try a failure'}</span></button>`;
    } else {
      const issues = findings();
      hint.textContent = 'A finding is a question worth asking. Look at the evidence.';
      dock.innerHTML = `<span class="traffic-dock-label">${icon('review')}</span><span class="traffic-dock-label">${issues.length ? `${issues.length} findings to consider` : 'Enabled checks are clear'}</span><span class="dock-divider"></span><button class="dock-button add-button" data-action="${issues.length ? 'next-finding' : 'set-design'}">${issues.length ? 'Inspect a finding' : 'Back to Design'}${icon('arrow')}</button>`;
    }
  }

  function panelFrame(label, content) {
    return `<div class="panel-heading"><span class="eyebrow">${label}</span><button class="icon-button small" data-action="close-panel" aria-label="Close context panel">${icon('close')}</button></div><div class="panel-body">${content}</div>`;
  }

  function renderSidecar() {
    let content;
    if (state.lens === 'review') content = renderReview();
    else if (state.lens === 'traffic' && currentPage().kind === 'flowchart') content = renderWalk();
    else if (state.lens === 'traffic') content = renderTraffic();
    else if (state.selectedEdgeId) content = renderEdgeInspector();
    else content = renderInspector();
    byId('sidecar-content').innerHTML = content;
  }

  function renderInspector() {
    const node = selectedNode();
    if (!node) return panelFrame('YOUR NOTEBOOK', `<div class="selected-icon green">${icon('book')}</div><h2 class="panel-title">Space to think.</h2><p class="panel-description">Select a component to see what it does, how it connects, and the decisions behind it.</p><button class="button primary full-width" data-action="add">${icon('plus')}Add a component</button><div class="model-notice">${icon('info')}<span>This is an interactive design prototype. Your production diagrams are untouched.</span></div>`);
    const tabs = `<div class="panel-tabs" role="tablist" aria-label="Component properties">${['details', 'behavior', 'notes'].map((tab) => `<button role="tab" aria-selected="${state.panelTab === tab}" tabindex="${state.panelTab === tab ? '0' : '-1'}" data-panel-tab="${tab}">${tab === 'behavior' ? 'Behavior' : tab[0].toUpperCase() + tab.slice(1)}</button>`).join('')}</div>`;
    let body;
    if (state.panelTab === 'notes') {
      body = `<div class="field"><label for="node-notes">What should someone know?</label><textarea id="node-notes" data-node-field="notes" rows="5">${escapeText(node.notes || '')}</textarea><small>Changes save in this browser when you leave the field.</small></div>${decisionCard()}`;
    } else if (state.panelTab === 'behavior') {
      body = currentPage().kind === 'flowchart'
        ? `<div class="model-notice">${icon('flow')}<span>A process step, not infrastructure. Follow its outgoing branches in Walk.</span></div><button class="button primary full-width" data-action="set-traffic">Walk this process ${icon('arrow')}</button>`
        : `${node.kind === 'database' ? `<div class="field"><label for="node-replicas">Modeled replicas</label><input id="node-replicas" data-node-field="replicas" type="number" min="1" max="12" value="${node.replicas || 1}"><small>Authored metadata. This does not provision or verify a real standby.</small></div>` : `<div class="properties"><div class="property-row"><span>Behavior</span><strong>${node.kind === 'queue' ? 'Asynchronous delivery' : node.kind === 'external' ? 'External dependency' : 'Request / response'}</strong></div><div class="property-row"><span>Provenance</span><strong>Illustrative example</strong></div></div>`}<div class="model-notice">${icon('info')}<span><strong>Modeled, not monitored.</strong><br>This prototype demonstrates the experience, not a production simulator.</span></div><button class="button full-width" data-action="preview-failure">${icon('alert')}Preview a failure</button>`;
    } else if (state.panelTab === 'edit') {
      body = `<div class="field"><label for="node-name">Component name</label><input id="node-name" data-node-field="name" value="${escapeText(node.name)}" maxlength="48"></div><div class="field"><label for="node-purpose">Purpose</label><textarea id="node-purpose" data-node-field="purpose" rows="3">${escapeText(node.purpose || '')}</textarea></div><div class="field"><label for="node-owner">Owner</label><input id="node-owner" data-node-field="owner" value="${escapeText(node.owner || '')}" maxlength="60"></div><button class="button soft full-width" data-action="finish-edit">Done editing ${icon('check')}</button>`;
    } else {
      const connections = currentPage().edges.filter((edge) => edge.from === node.id);
      body = `<div class="properties"><div class="property-row"><span>Owner</span><strong><span class="avatar">${escapeText((node.owner || 'N').slice(0, 1))}</span>${escapeText(node.owner || 'Not specified')}</strong></div><div class="property-row"><span>${currentPage().kind === 'flowchart' ? 'Type' : 'Interface'}</span><strong>${escapeText(node.runtime || (node.kind === 'database' ? 'SQL / persistent' : node.kind === 'queue' ? 'Event / async' : node.kind === 'external' ? 'External API' : currentPage().kind === 'flowchart' ? node.kind : 'HTTPS / REST'))}</strong></div><div class="property-row"><span>Design status</span><strong class="status-pill"><span class="small-dot"></span>${escapeText(node.status || 'Planned')}</strong></div></div><button class="text-button" style="padding-left:0" data-action="edit-node">${icon('design')} Edit details</button><div class="section-rule"><div class="panel-subheading"><h3>CONNECTED TO</h3><span class="tiny-count">${connections.length}</span></div><div class="connection-list">${connections.map((edge) => `<button class="${edge.tone}" data-node="${escapeText(edge.to)}">${icon(nodeById(edge.to)?.icon || 'node')}<span>${escapeText(nodeById(edge.to)?.name)}</span><span class="connection-kind">${escapeText(edge.label || 'link')}</span></button>`).join('') || '<p class="panel-description">No outgoing connections. This can be the end of a path.</p>'}</div></div><div class="section-rule"><div class="panel-subheading"><h3>THE THINKING BEHIND IT</h3>${icon('note')}</div>${decisionCard()}</div><div class="panel-bottom"><button class="button soft full-width" data-action="set-traffic">${icon('traffic')}${currentPage().kind === 'flowchart' ? 'Walk the process' : 'Follow a request'}${icon('arrow')}</button><span class="panel-footnote">${icon('lock')}Example data. Yours to explore.</span></div>`;
    }
    return panelFrame('INSPECTOR', `<div class="selected-icon ${node.tone}">${icon(node.icon || 'node')}</div><h2 class="panel-title">${escapeText(node.name)}</h2><p class="panel-description">${escapeText(node.purpose || node.subtitle)}</p><div class="object-id"><span class="small-dot"></span>${escapeText(node.id)}<span>·</span> ${currentPage().kind === 'flowchart' ? 'Process step' : 'Architecture component'}</div>${tabs}${body}`);
  }

  function decisionCard() {
    return `<button class="decision-card" data-action="decisions"><span class="eyebrow">${icon('note')}DECISION 001</span><strong>Let the emails wait.</strong><p>An email outage shouldn't become a checkout outage. Keep the two paths independent.</p><span class="decision-footer"><span>Accepted · example rationale</span><span>Read the why ↗</span></span></button>`;
  }

  function renderEdgeInspector() {
    const edge = currentPage().edges.find((item) => item.id === state.selectedEdgeId);
    if (!edge) return renderInspector();
    return panelFrame('CONNECTION', `<div class="selected-icon ${edge.tone}">${icon('connect')}</div><h2 class="panel-title">A little context<br>between the boxes.</h2><p class="panel-description">${escapeText(nodeById(edge.from)?.name)} → ${escapeText(nodeById(edge.to)?.name)}</p><div class="field"><label for="edge-label">Connection label</label><input id="edge-label" data-edge-field="label" value="${escapeText(edge.label || '')}" maxlength="30"></div><div class="property-row"><span>Call style</span><strong>${edge.async ? 'Asynchronous' : 'Synchronous'}</strong></div><div class="model-notice">${icon('info')}<span>${Number.isFinite(edge.latency) ? `${edge.latency} ms is an authored example, not a measurement.` : 'Latency is unspecified. The prototype does not invent a timing.'}</span></div><button class="button full-width" data-node="${escapeText(edge.to)}">Inspect destination ${icon('arrow')}</button>`);
  }

  function renderTraffic() {
    const failureId = state.previewFailure || state.failure;
    if (failureId) return renderFailure(failureId);
    const route = activeRoute();
    const active = nodeById(route[state.step]);
    const descriptions = {
      browser: 'A customer chooses their ticket and submits the order.', gateway: 'The gateway authenticates the request and passes it to Orders.',
      orders: 'Orders coordinates the purchase and writes the confirmed result.', database: 'The order is committed to the source of truth.',
      events: 'A confirmation event is published without waiting for email delivery.', worker: 'The receipt worker picks up the event and emails the customer.',
    };
    return panelFrame('FOLLOW A REQUEST', `<div class="selected-icon blue">${icon('traffic')}</div><h2 class="panel-title">One request.<br>The whole picture.</h2><p class="panel-description">${currentPage().id === 'checkout' ? 'Follow an order through the system. Each stop is a small part of a bigger story.' : 'Follow this illustrative route, one component at a time.'}</p>${currentPage().id === 'checkout' ? `<div class="field"><label for="scenario-select">Choose a scenario</label><select id="scenario-select"><option value="order" ${state.routeId === 'order' ? 'selected' : ''}>Place an order</option><option value="receipt" ${state.routeId === 'receipt' ? 'selected' : ''}>Send the receipt</option></select></div>` : ''}<ol class="route-steps">${route.map((id, index) => `<li class="${index === state.step ? 'active' : ''}"><button data-step="${index}" aria-current="${index === state.step ? 'step' : 'false'}"><span class="step-number">${index < state.step ? '✓' : index + 1}</span><span><strong>${escapeText(nodeById(id)?.name)}</strong><small>${escapeText(nodeById(id)?.subtitle || 'Next step in the route')}</small></span></button></li>`).join('')}</ol><div class="evidence-path"><strong>Step ${state.step + 1} · ${escapeText(active?.name || 'No route yet')}</strong><span>${escapeText(descriptions[active?.id] || active?.purpose || 'Connect some components to create a path.')}</span></div><div class="model-notice">${icon('info')}<span>Illustrative playback. No live requests, measured timings, or production systems are connected.</span></div><button class="button full-width" data-action="preview-failure">${icon('alert')}What if something fails?</button>`);
  }

  function renderFailure(id) {
    const node = nodeById(id);
    const impact = failureImpact(id);
    return panelFrame('FAILURE REHEARSAL', `<button class="back-link" data-action="restore-failure">${icon('back')}Back to the request</button><div class="selected-icon rose">${icon('alert')}</div><h2 class="panel-title">What happens<br>when this stops?</h2><span class="failure-label">${icon('alert')}${state.previewFailure ? 'Preview only · not applied' : 'Rehearsal active'}</span><p class="panel-description"><strong>${escapeText(node?.name)}</strong> is unavailable in this example. The diagram is still safe to explore.</p><div class="summary-stat-row"><div class="summary-stat"><strong>${impact.affected.length}</strong><span>blocked dependencies</span></div><div class="summary-stat"><strong>${impact.delayed.length}</strong><span>delayed steps</span></div></div><div class="panel-subheading"><h3>WHY THIS MATTERS</h3></div><div class="evidence-path"><strong>${escapeText(node?.name)} → ${escapeText(nodeById(impact.affected[0] || impact.delayed[0])?.name || 'end of path')}</strong><span>${escapeText(impact.explanation)}</span></div><div class="panel-subheading"><h3>THE ASSUMPTIONS</h3></div><p class="panel-description">This is a curated example of the V5 experience, not the production simulation engine. Capacity, retries, and independent failure domains are not evaluated here.</p><div class="panel-actions"><button class="button" data-action="restore-failure">${state.previewFailure ? 'Cancel preview' : 'Restore all'}</button>${state.previewFailure ? '<button class="button primary" data-action="apply-failure">Apply to rehearsal</button>' : '<button class="button primary" data-action="copy-evidence">Copy explanation</button>'}</div>`);
  }

  function findings() {
    if (currentPage().kind === 'flowchart') {
      return currentPage().nodes.filter((node) => node.kind === 'decision' && currentPage().edges.filter((edge) => edge.from === node.id).length < 2).map((node) => ({ id: `branch-${node.id}`, target: node.id, title: 'A decision needs another path.', description: 'This decision has fewer than two outgoing choices.', kind: 'Logic', name: node.name }));
    }
    const result = [];
    const store = currentPage().nodes.find((node) => node.kind === 'database' && (node.replicas || 1) < 2);
    if (store) result.push({ id: 'database-replicas', target: store.id, title: 'One database. No second chance.', description: 'This store has one modeled replica. Explore what depends on it before choosing a resilience strategy.', kind: 'Resilience', name: store.name });
    if (currentPage().id === 'checkout' && !state.data.decisionOwner) result.push({ id: 'decision-owner', target: 'events', title: 'A good decision needs an owner.', description: 'The asynchronous receipt decision has a rationale, but nobody is named to keep it current.', kind: 'Documentation', name: 'Decision 001' });
    return result;
  }

  function renderReview() {
    const items = findings();
    const current = items.find((finding) => finding.id === state.reviewId);
    if (!current) return panelFrame('THE REVIEW DESK', `<div class="selected-icon amber">${icon('review')}</div><h2 class="panel-title">Better questions.<br>Stronger systems.</h2><p class="panel-description">Not a score. A few things worth a closer look, with the evidence to help you decide.</p>${items.length ? items.map((finding) => `<button class="finding-card" data-finding="${escapeText(finding.id)}"><span class="finding-type">${icon(finding.kind === 'Resilience' ? 'alert' : 'note')}${finding.kind}</span><strong>${escapeText(finding.title)}</strong><p>${escapeText(finding.description)}</p><span class="finding-footer"><span>${escapeText(finding.name)}</span>${icon('arrow')}</span></button>`).join('') : `<div class="all-clear">${icon('check')}<h3>A little more clarity.</h3><p>No findings from the enabled demo checks. This isn't a certification of your architecture.</p></div>`}<div class="model-notice">${icon('info')}<span>These are illustrative checks over this notebook. Review doesn't certify production resilience.</span></div><button class="text-button" data-action="decisions">See the documented decisions ↗</button>`);
    const node = nodeById(current.target);
    const fix = current.id === 'database-replicas';
    return panelFrame('FINDING DETAILS', `<button class="back-link" data-action="review-list">${icon('back')}All findings</button><span class="finding-type">${icon('alert')}${current.kind}</span><h2 class="panel-title">${escapeText(current.title)}</h2><p class="panel-description">${escapeText(current.description)}</p><div class="evidence-path"><strong>${escapeText(current.name)}</strong><span>${fix ? 'One modeled replica is a single dependency in this example. Adding a number in a diagram does not create a standby in production.' : 'Someone should revisit this decision when the delivery requirements change.'}</span></div>${fix ? state.fixPreview ? `<div class="panel-subheading"><h3>EXACT CHANGE · PREVIEW</h3></div><div class="change-preview"><div><span>Modeled replicas</span><strong>${node?.replicas || 1}</strong></div>${icon('arrow')}<div class="after"><span>Proposed</span><strong>2</strong></div></div><p class="panel-description">Only this component's replica metadata changes. No nodes are deployed. You can undo this in one step.</p><div class="panel-actions"><button class="button" data-action="cancel-fix">Cancel</button><button class="button primary" data-action="apply-fix">Set modeled replicas to 2</button></div>` : `<button class="button primary full-width" data-action="preview-fix">Preview a change ${icon('arrow')}</button><button class="text-button" data-action="preview-failure">Or inspect the failure first ↗</button>` : `<div class="field"><label for="decision-owner">Decision owner</label><input id="decision-owner" placeholder="e.g. Core platform" maxlength="60"></div><button class="button primary full-width" data-action="save-owner">Assign owner ${icon('check')}</button>`}`);
  }

  function renderWalk() {
    const currentId = state.walkPath.at(-1);
    const node = nodeById(currentId);
    const choices = currentPage().edges.filter((edge) => edge.from === currentId);
    return panelFrame('WALK THE PROCESS', `<div class="selected-icon violet">${icon('flow')}</div><h2 class="panel-title">Take it one<br>decision at a time.</h2><p class="panel-description">Choose a path. Follow the consequence. There's always a way back.</p><span class="eyebrow">CURRENT STEP</span><h3 class="walk-current">${escapeText(node?.name || 'Start the walkthrough')}</h3><p class="panel-description">${escapeText(node?.purpose || 'Add a step to begin.')}</p><div class="flow-choices">${choices.map((edge) => `<button class="button ${choices.length === 1 || edge.label === 'Yes' ? 'primary' : ''}" data-walk-edge="${escapeText(edge.id)}">${escapeText(choices.length === 1 ? 'Continue' : edge.label || 'Next')}${icon('arrow')}</button>`).join('') || '<div class="model-notice">This path is complete. Go back to try another outcome.</div>'}</div><div class="section-rule"><span class="eyebrow">YOUR PATH SO FAR</span><div class="flow-path">${state.walkPath.map((id) => escapeText(nodeById(id)?.name)).join(' → ')}</div></div><div class="panel-actions"><button class="button" data-action="walk-back" ${state.walkPath.length > 1 ? '' : 'disabled'}>${icon('back')}Back a step</button><button class="button" data-action="walk-reset">Start again</button></div>`);
  }

  function stopPlayback() {
    clearInterval(state.timer);
    state.timer = null;
    state.playing = false;
  }

  function setStep(index) {
    stopPlayback();
    state.step = Math.min(Math.max(0, index), Math.max(0, activeRoute().length - 1));
    state.failure = null;
    state.previewFailure = null;
    renderStage();
    renderDock();
    renderSidecar();
    announce(`Step ${state.step + 1}: ${nodeById(activeRoute()[state.step])?.name || 'No route'}`);
  }

  function togglePlay() {
    if (state.playing) { stopPlayback(); renderDock(); renderWires(); return; }
    const route = activeRoute();
    if (route.length < 2) return;
    state.failure = null;
    state.previewFailure = null;
    if (state.step >= route.length - 1) state.step = 0;
    state.playing = true;
    state.timer = setInterval(() => {
      state.step += 1;
      if (state.step >= route.length - 1) stopPlayback();
      renderStage(); renderDock(); renderSidecar();
      announce(`Step ${state.step + 1}: ${nodeById(activeRoute()[state.step])?.name}`);
    }, 1500);
    renderStage(); renderDock(); renderSidecar();
  }

  function previewFailure() {
    const target = selectedNode();
    const targetId = target && ['database', 'external'].includes(target.kind) ? target.id : currentPage().nodes.find((node) => node.kind === 'database')?.id || target?.id || currentPage().nodes[0]?.id;
    if (!targetId) return toast('Add a component first.');
    if (currentPage().kind === 'flowchart') return toast('Flowcharts use Walk to explore outcomes, not infrastructure failures.');
    stopPlayback();
    state.lens = 'traffic';
    state.previewFailure = targetId;
    state.failure = null;
    state.panelOpen = true;
    render();
    announce('Failure preview. Nothing has been applied to your notebook.');
  }

  function walkEdge(edgeId) {
    const edge = currentPage().edges.find((item) => item.id === edgeId && item.from === state.walkPath.at(-1));
    if (!edge) return;
    if (state.walkPath.length >= 30) return toast('This demo walk is limited to 30 steps. Restart to explore another path.');
    state.walkPath.push(edge.to);
    state.step = state.walkPath.length - 1;
    renderStage(); renderDock(); renderSidecar();
    announce(`Now at ${nodeById(edge.to)?.name}.`);
  }

  function openComposer(scope = 'all', query = '') {
    state.scope = scope;
    state.resultIndex = 0;
    showDialog('composer-dialog');
    byId('composer-input').value = query;
    updateComposer();
    byId('composer-input').focus();
  }

  function stencilFor(name) {
    const text = name.toLowerCase();
    if (/postgres|database|store|mysql/.test(text)) return { kind: 'database', icon: 'database', tone: 'green' };
    if (/cache|redis/.test(text)) return { kind: 'cache', icon: 'cache', tone: 'green' };
    if (/queue|events|kafka/.test(text)) return { kind: 'queue', icon: 'queue', tone: 'amber' };
    if (/client|browser|web/.test(text)) return { kind: 'browser', icon: 'browser', tone: 'blue' };
    if (/gateway|router/.test(text)) return { kind: 'gateway', icon: 'gateway', tone: 'blue' };
    return { kind: 'service', icon: 'service', tone: 'blue' };
  }

  function parseChain(query) {
    const names = query.split(/\s*>\s*/).map((part) => part.trim());
    if (names.length < 2 || names.some((name) => !name)) return { error: 'Put a component name on each side of >. For example: client > API > database.' };
    if (names.length > 6) return { error: 'Keep this prototype chain to six components or fewer.' };
    if (names.some((name) => name.length > 40)) return { error: 'Keep component names under 40 characters for this preview.' };
    return { names };
  }

  function updateComposer() {
    const query = byId('composer-input').value.trim();
    const lower = query.toLowerCase();
    state.resultActions = [];
    state.resultIndex = 0;
    draftChain = null;
    document.querySelectorAll('[data-scope]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.scope === state.scope)));
    if (query.includes('>') && ['all', 'add'].includes(state.scope)) {
      const parsed = parseChain(query);
      if (parsed.error) { byId('composer-results').innerHTML = `<p class="chain-error" role="status">${escapeText(parsed.error)}</p>`; return; }
      draftChain = parsed.names;
      byId('composer-results').innerHTML = `<div class="chain-preview"><span class="eyebrow">A SENTENCE BECOMES A SYSTEM</span><div class="chain-nodes">${parsed.names.map((name, index) => `${index ? icon('arrow') : ''}<span class="chain-node">${icon(stencilFor(name).icon)}${escapeText(name)}</span>`).join('')}</div><p>${parsed.names.length} new components · ${parsed.names.length - 1} connections · one undo step.</p><button class="button primary full-width" data-action="create-chain">Create on a new example page ${icon('arrow')}</button><p style="margin:12px 0 0;font-size:10px">Preview only until you create it. Your existing pages stay unchanged.</p></div>`;
      return;
    }
    const groups = [];
    const addResult = (group, title, detail, iconName, action, tone = 'green', tag = '') => {
      let match = groups.find((item) => item.name === group);
      if (!match) { match = { name: group, results: [] }; groups.push(match); }
      const index = state.resultActions.length;
      state.resultActions.push(action);
      match.results.push(`<button class="composer-result ${index === 0 ? 'focused' : ''}" data-result="${index}"><span class="result-icon ${tone}">${icon(iconName)}</span><span><strong>${escapeText(title)}</strong><small>${escapeText(detail)}</small></span>${tag ? `<span class="result-tag">${escapeText(tag)}</span>` : icon('arrow')}</button>`);
    };
    if (['all', 'find'].includes(state.scope)) {
      state.data.pages.forEach((page) => page.nodes.filter((node) => `${node.name} ${node.owner || ''} ${node.kind}`.toLowerCase().includes(lower)).slice(0, query ? 8 : 2).forEach((node) => addResult('In your notebook', `Go to ${node.name}`, `${page.title} · ${node.owner || 'No owner'}`, node.icon || 'node', () => { switchPage(page.id); selectNode(node.id); }, node.tone, 'FIND')));
    }
    if (['all', 'add'].includes(state.scope)) {
      const stencils = [['Service / API', 'service', 'service', 'blue'], ['Database', 'database', 'database', 'green'], ['Cache', 'cache', 'cache', 'green'], ['Message queue', 'queue', 'queue', 'amber'], ['External service', 'external', 'globe', 'violet']];
      stencils.filter(([name]) => !lower || name.toLowerCase().includes(lower)).forEach(([name, kind, iconName, tone]) => addResult('Add to the picture', `Add ${name}`, 'Place a component on the current page', iconName, () => addNode(name, { kind, icon: iconName, tone }), tone, 'ADD'));
      if (query && !stencils.some(([name]) => name.toLowerCase().includes(lower))) addResult('Add to the picture', `Create “${query.slice(0, 40)}”`, 'A new service with your name', 'plus', () => addNode(query.slice(0, 40), stencilFor(query)), 'blue', 'ADD');
      if (!query) addResult('A faster start', 'Build a connected system', 'Type: client > gateway > orders API > database', 'connect', () => openComposer('add', 'client > gateway > orders API > database'), 'green');
    }
    if (['all', 'commands'].includes(state.scope)) {
      const commands = [
        ['Follow a request', 'Traffic, one step at a time', 'traffic', () => setLens('traffic')],
        ['Review this system', 'Inspect the assumptions', 'review', () => setLens('review')],
        ['Present the story', 'Three scenes, one explanation', 'present', enterPresentation],
        ['Save a checkpoint', 'Keep a local point to return to', 'history', saveCheckpoint],
        ['Switch theme', 'Vellum or Graphite', 'moon', setTheme],
        ['Fit the diagram', 'See the whole page', 'fit', fitDiagram],
        ['Export this notebook', 'A picture or a portable explanation', 'share', openShare],
        ['Open notebook home', 'Make the system make sense', 'book', () => showDialog('home-dialog')],
      ];
      commands.filter(([title, detail]) => `${title} ${detail}`.toLowerCase().includes(lower)).forEach(([title, detail, iconName, action]) => addResult('Do something', title, detail, iconName, action, 'green', 'COMMAND'));
    }
    byId('composer-results').innerHTML = groups.map((group) => `<div class="result-heading">${group.name.toUpperCase()}</div>${group.results.join('')}`).join('') || '<p class="composer-empty">Nothing matches yet. Try a component name, or switch scopes.</p>';
  }

  function activateResult(index) {
    const action = state.resultActions[index];
    if (!action) return;
    closeDialogs();
    action();
  }

  function addNode(name, stencil) {
    closeDialogs();
    const id = `component-${crypto.randomUUID()}`;
    if (currentPage().nodes.length >= 50) return toast('This prototype supports up to 50 components per page.');
    commit(() => {
      const count = currentPage().nodes.length;
      const column = count % 4;
      const row = Math.floor(count / 4);
      currentPage().nodes.push({ id, name, subtitle: 'A new idea', ...stencil, x: 40 + column * 245, y: 80 + row * 180, purpose: 'Add a sentence about what this component is responsible for.', owner: '', status: 'Planned', notes: '' });
      state.selectedId = id;
      state.selectedEdgeId = null;
      state.lens = 'design';
      state.panelOpen = true;
      state.panelTab = 'edit';
    }, `${name} added.`);
    fitDiagram();
    byId('node-name')?.focus();
  }

  function createChain() {
    if (!draftChain || state.data.pages.length >= 32) return toast('This prototype supports up to 32 pages.');
    const names = [...draftChain];
    const pageId = `page-${crypto.randomUUID()}`;
    closeDialogs();
    commit(() => {
      const nodes = names.map((name, index) => ({ id: `${pageId}-${index}`, name, subtitle: 'Your idea, connected', ...stencilFor(name), x: 35 + index * 220, y: 252, owner: '', status: 'Planned', purpose: `Describe the role of ${name}.`, notes: '' }));
      const edges = nodes.slice(1).map((node, index) => ({ id: `${pageId}-edge-${index}`, from: nodes[index].id, to: node.id, tone: node.tone, label: 'request' }));
      state.data.pages.push({ id: pageId, title: `New system ${state.data.pages.length - 2}`, headline: 'An idea, connected.', description: 'A sentence became a system. Now make it your own.', kind: 'architecture', nodes, edges });
      state.pageId = pageId;
      state.selectedId = nodes[0].id;
      state.panelOpen = !narrowScreen.matches;
      state.lens = 'design';
      state.failure = null;
      state.previewFailure = null;
      state.panelTab = 'details';
    }, `${names.length} components created on a new page.`);
    fitDiagram();
  }

  function newPage() {
    if (state.data.pages.length >= 32) return toast('This prototype supports up to 32 pages.');
    closeDialogs();
    stopPlayback();
    const id = `page-${crypto.randomUUID()}`;
    commit(() => {
      state.data.pages.push({ id, title: `Untitled ${state.data.pages.length - 2}`, headline: 'Something worth exploring.', description: 'Start small. Connect the pieces. Find the story.', kind: 'architecture', nodes: [], edges: [] });
      state.pageId = id;
      state.selectedId = null;
      state.selectedEdgeId = null;
      state.panelOpen = false;
      state.lens = 'design';
      state.failure = null;
      state.previewFailure = null;
    }, 'A new page, ready for an idea.');
    fitDiagram();
  }

  function openNotebookDialog(title, eyebrow, body) {
    byId('notebook-dialog-content').innerHTML = `<div class="dialog-heading"><div><span class="eyebrow">${escapeText(eyebrow)}</span><h2 id="notebook-dialog-title">${escapeText(title)}</h2></div><button class="icon-button" data-action="close-dialog" aria-label="Close dialog">${icon('close')}</button></div><div class="notebook-dialog-body">${body}</div>`;
    showDialog('notebook-dialog');
  }

  function openDecisions() {
    openNotebookDialog('Keep the why close.', 'THE THINKING BEHIND THE SYSTEM', `<article class="decision-detail"><span class="eyebrow">DECISION 001 · ACCEPTED</span><h3>Let the emails wait.</h3><div class="decision-meta"><span>Owner: ${escapeText(state.data.decisionOwner || 'Not assigned')}</span><span>Scope: order events</span></div><p><strong>Context.</strong> A customer should not lose an order because the email service is slow.</p><p><strong>Choice.</strong> Publish an event after confirming the order. Deliver the receipt asynchronously.</p><p><strong>Trade-off.</strong> Receipts can arrive later. The worker needs retry behavior and duplicate protection in a real implementation.</p><button class="text-button" data-action="inspect-events">See this decision on the map ↗</button></article><article class="decision-detail"><span class="eyebrow">DECISION 002 · PROPOSED</span><h3>Design the fallback before the outage.</h3><p>Document an alternative regional path, then validate data consistency, independent failure domains, and actual capacity outside this prototype.</p><button class="text-button" data-page="regions">Explore the regional view ↗</button></article><p>These are authored example decisions, not operational approvals.</p>`);
  }

  function saveCheckpoint() {
    const record = { id: crypto.randomUUID(), name: `Checkpoint ${state.snapshots.length + 1}`, timestamp: Date.now(), data: clone(state.data) };
    state.snapshots.unshift(record);
    state.snapshots = state.snapshots.slice(0, 10);
    const saved = persist();
    renderNavigation();
    if (byId('notebook-dialog').open) openSnapshots();
    if (saved) toast('Checkpoint saved in this browser.');
  }

  function openSnapshots() {
    const countNodes = (data) => data.pages.reduce((total, page) => total + page.nodes.length, 0);
    openNotebookDialog('A point to come back to.', 'LOCAL CHECKPOINTS', `<p>Try a new direction without losing the old one. Checkpoints contain this prototype's data only, and stay in this browser.</p><button class="button primary" data-action="save-checkpoint">${icon('plus')}Save a checkpoint</button><div style="margin-top:22px">${state.snapshots.map((snapshot) => `<div class="snapshot-row"><div><strong>${escapeText(snapshot.name)}</strong><small>${new Date(snapshot.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${snapshot.data.pages.length} pages · ${countNodes(snapshot.data)} components</small></div><button class="button" data-restore-snapshot="${escapeText(snapshot.id)}">Restore</button></div>`).join('') || '<div class="model-notice">Your first checkpoint starts here. Save one before trying a change.</div>'}</div><p>Restore is undoable during this session. Local checkpoints are not an external backup.</p>`);
  }

  function previewArrange() {
    const count = currentPage().nodes.length;
    if (!count) return openComposer('add');
    openNotebookDialog('Give the ideas some room.', 'ARRANGE · PREVIEW', `<p>This prototype's tidy layout places ${count} components in a four-column grid. It changes positions only. Names, notes, and connections stay intact.</p><div class="chain-nodes">${currentPage().nodes.slice(0, 4).map((node) => `<span class="chain-node">${icon(node.icon || 'node')}${escapeText(node.name)}</span>`).join('')}</div><div class="model-notice">${icon('info')}This is an illustrative layout, not the production ELK arranger. Applying it is one undo step.</div><div class="panel-actions"><button class="button" data-action="close-dialog">Keep this layout</button><button class="button primary" data-action="apply-arrange">Apply grid layout</button></div>`);
  }

  function pictureSvg() {
    const page = currentPage();
    const size = worldSize();
    const colors = { blue: '#416cba', green: '#427a60', amber: '#9a6728', violet: '#8060a6', rose: '#b4434d' };
    const edges = page.edges.map((edge) => {
      const geometry = edgeGeometry(edge, page);
      return geometry ? `<path d="${geometry.path}" fill="none" stroke="${colors[edge.tone] || colors.blue}" stroke-width="2" ${edge.async ? 'stroke-dasharray="6 5"' : ''} marker-end="url(#export-arrow)"/>` : '';
    }).join('');
    const nodes = page.nodes.map((node) => {
      const titleLines = node.name.length > 20 ? node.name.match(/.{1,20}(?:\s|$)|\S{1,20}/g)?.slice(0, 2) || [node.name] : [node.name];
      return `<g transform="translate(${node.x} ${node.y})"><rect width="172" height="108" rx="${node.kind === 'queue' || node.kind === 'terminal' ? 23 : 10}" fill="white" stroke="${colors[node.tone] || colors.blue}" stroke-width="1.4" ${node.kind === 'external' ? 'stroke-dasharray="5 4"' : ''}/><text x="16" y="24" font-size="9" fill="${colors[node.tone] || colors.blue}">${escapeText(node.kind.toUpperCase())}</text>${titleLines.map((line, index) => `<text x="16" y="${51 + index * 20}" font-size="16" font-weight="600" fill="#23332e">${escapeText(line.trim())}</text>`).join('')}<text x="16" y="91" font-size="9" fill="#64706a">${escapeText((node.subtitle || '').slice(0, 30))}</text></g>`;
    }).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height + 105}" viewBox="0 0 ${size.width} ${size.height + 105}" role="img" aria-labelledby="svg-title svg-description" style="font-family:Arial,sans-serif"><title id="svg-title">${escapeText(page.title)} — ConduitCraft V5 concept</title><desc id="svg-description">${escapeText(page.description)} Example architecture, not a monitored production system.</desc><defs><marker id="export-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M1 1 6 3.5 1 6" fill="none" stroke="#64706a"/></marker></defs><rect width="100%" height="100%" fill="#f4f6f3"/><text x="32" y="34" fill="#23332e" font-size="23" font-weight="600">${escapeText(page.title)}</text><text x="32" y="55" fill="#64706a" font-size="10">Marquee / System notebook · Example, not live telemetry</text><g transform="translate(0 55)">${edges}${nodes}</g><text x="32" y="${size.height + 88}" font-size="10" fill="#64706a">REQUEST — blue     DATA — green     ASYNC — amber, dashed     EXTERNAL — violet</text></svg>`;
  }

  function explanationMarkdown() {
    const page = currentPage();
    return `# ${page.title}\n\n${page.description || ''}\n\n> ConduitCraft V5 design prototype. Illustrative architecture, not production telemetry.\n\n## Components\n\n${page.nodes.map((node) => `- **${node.name.replace(/[\r\n]/g, ' ')}** — ${node.purpose || node.subtitle || 'No purpose specified.'}${node.notes ? `\n  Note: ${node.notes}` : ''}`).join('\n')}\n\n## Connections\n\n${page.edges.map((edge) => `- ${nodeById(edge.from)?.name} → ${nodeById(edge.to)?.name}: ${edge.label || 'connection'}${edge.async ? ' (asynchronous)' : ''}`).join('\n')}\n\n## Example decision\n\nLet the emails wait: publish confirmation events after committing orders, then send receipts independently. This trades immediate email delivery for an isolated checkout path.\n\n## Limitations\n\nThis exported explanation is a prototype artifact. It does not validate capacity, actual failover behavior, availability, or security.\n`;
  }

  function openShare() {
    byId('export-preview-art').innerHTML = pictureSvg();
    byId('export-preview-title').textContent = currentPage().title;
    showDialog('share-dialog');
  }

  function downloadExport() {
    const format = document.querySelector('input[name="export-format"]:checked')?.value || 'svg';
    const payload = format === 'svg' ? pictureSvg() : format === 'markdown' ? explanationMarkdown() : JSON.stringify({ format: 'conduitcraft-v5-prototype', version: 1, data: state.data }, null, 2);
    const types = { svg: 'image/svg+xml', markdown: 'text/markdown', json: 'application/json' };
    const extensions = { svg: 'svg', markdown: 'md', json: 'json' };
    const blob = new Blob([payload], { type: types[format] });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${format === 'json' ? 'marquee-prototype-notebook' : currentPage().title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${extensions[format]}`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast('Export prepared. Your notebook is unchanged.');
  }

  async function copyEvidence() {
    const id = state.failure || state.previewFailure;
    const impact = failureImpact(id);
    const text = `## Illustrative failure: ${nodeById(id)?.name}\n\n${impact.explanation}\n\nBlocked dependencies: ${impact.affected.length}. Delayed steps: ${impact.delayed.length}.\n\nThis is a curated ConduitCraft V5 prototype example, not production telemetry or a verified resilience assessment.`;
    try {
      await navigator.clipboard.writeText(text);
      toast('Explanation copied, including its assumptions.');
    } catch {
      openNotebookDialog('Your explanation, ready to copy.', 'CLIPBOARD UNAVAILABLE', `<p>Select and copy the text below.</p><textarea class="copy-fallback" aria-label="Failure explanation" readonly>${escapeText(text)}</textarea>`);
      document.querySelector('.copy-fallback').select();
    }
  }

  function enterPresentation() {
    closeDialogs();
    if (currentPage().kind === 'flowchart') { setLens('traffic'); return; }
    if (state.presenting) return;
    state.presentationReturn = { lens: state.lens, camera: { ...state.camera }, panelOpen: state.panelOpen, selectedId: state.selectedId, selectedEdgeId: state.selectedEdgeId, failure: state.failure, previewFailure: state.previewFailure, step: state.step };
    stopPlayback();
    state.presenting = true;
    state.scene = 0;
    state.failure = null;
    state.previewFailure = null;
    document.body.classList.add('presenting');
    byId('presentation-header').hidden = false;
    byId('presentation-caption').hidden = false;
    byId('presentation-controls').hidden = false;
    renderScene();
    document.querySelector('[data-action="exit-present"]').focus();
  }

  function renderScene() {
    const scenes = [
      ['A system is a story.', 'Start with the big picture. What enters, what does the work, and what we depend on.'],
      ['Follow the thread.', 'A request moves from the storefront to the source of truth. Every connection has a reason.'],
      ['Make the assumptions visible.', 'What if the database is unavailable? This example reveals the dependency—not a prediction of production downtime.'],
    ];
    state.lens = state.scene > 0 ? 'traffic' : 'design';
    state.step = state.scene > 0 ? Math.min(2, activeRoute().length - 1) : 0;
    state.failure = state.scene === 2 ? currentPage().nodes.find((node) => node.kind === 'database')?.id : null;
    byId('presentation-caption').innerHTML = `<span class="eyebrow">${String(state.scene + 1).padStart(2, '0')} / THE MARQUEE STORY · ILLUSTRATIVE EXAMPLE</span><h2>${scenes[state.scene][0]}</h2><p>${scenes[state.scene][1]}</p>`;
    byId('presentation-controls').innerHTML = `<button class="icon-button" data-action="scene-back" aria-label="Previous scene" ${state.scene === 0 ? 'disabled' : ''}>${icon('back')}</button><span>${state.scene + 1} / 3</span><button class="icon-button" data-action="scene-next" aria-label="Next scene" ${state.scene === 2 ? 'disabled' : ''}>${icon('chevron')}</button>`;
    renderStage();
    const renderedScene = state.scene;
    requestAnimationFrame(() => { if (state.presenting && state.scene === renderedScene) fitDiagram(); });
  }

  function exitPresentation() {
    if (!state.presenting) return;
    state.presenting = false;
    cancelAnimationFrame(resizeFrame);
    document.body.classList.remove('presenting');
    byId('presentation-header').hidden = true;
    byId('presentation-caption').hidden = true;
    byId('presentation-controls').hidden = true;
    Object.assign(state, state.presentationReturn);
    render();
    requestAnimationFrame(applyCamera);
    document.querySelector('[data-action="present"]').focus({ preventScroll: true });
  }

  const actions = {
    home: () => showDialog('home-dialog'),
    theme: setTheme,
    search: () => openComposer('all'),
    add: () => openComposer('add'),
    'example-chain': () => openComposer('add', 'client > API > database'),
    'create-chain': createChain,
    'new-page': newPage,
    blank: newPage,
    'close-dialog': closeDialogs,
    'close-panel': () => setPanel(false),
    navigator: () => {
      if (compactScreen.matches) byId('app-shell').classList.toggle('nav-open');
      else byId('app-shell').classList.toggle('nav-closed');
      byId('app-shell').querySelector('.navigator-toggle').style.display = 'inline-grid';
    },
    'page-info': () => openNotebookDialog(currentPage().title, 'ABOUT THIS DIAGRAM', `<p>${escapeText(currentPage().description || 'A space for your ideas.')}</p><div class="model-notice">${icon('info')}This V5 concept is separate from the production application. It demonstrates interaction and visual direction using example data. Changes use a separate browser-storage key.</div><button class="button" data-action="guide">Explore the prototype controls ${icon('arrow')}</button>`),
    'set-traffic': () => setLens('traffic'),
    'set-design': () => setLens('design'),
    'select-tool': () => { state.connecting = false; state.connectSource = null; renderDock(); },
    connect: () => { state.connecting = !state.connecting; state.connectSource = null; renderDock(); announce(state.connecting ? 'Choose the first component, then the second.' : 'Connect canceled.'); },
    'add-note': () => { if (!selectedNode()) return toast('Select a component, then add its note.'); state.panelTab = 'notes'; setPanel(true); renderSidecar(); byId('node-notes')?.focus(); },
    'edit-node': () => { state.panelTab = 'edit'; renderSidecar(); byId('node-name')?.focus(); },
    'finish-edit': () => { state.panelTab = 'details'; renderSidecar(); },
    undo,
    arrange: previewArrange,
    'apply-arrange': () => { closeDialogs(); commit(() => currentPage().nodes.forEach((node, index) => { node.x = 40 + index % 4 * 240; node.y = 90 + Math.floor(index / 4) * 200; }), 'Grid layout applied.'); fitDiagram(); },
    fit: fitDiagram,
    'read-view': () => {
      const target = selectedNode() || currentPage().nodes[Math.floor(currentPage().nodes.length / 2)];
      if (!target) return;
      const scale = Math.max(.9, Math.min(1.1, viewport.clientWidth / 650));
      state.camera = { scale, panX: viewport.clientWidth / 2 - (target.x + NODE_WIDTH / 2) * scale, panY: viewport.clientHeight / 2 - (target.y + NODE_HEIGHT / 2) * scale };
      applyCamera();
      announce('Reading view. Drag the canvas to explore, or use Fit to see the whole system.');
    },
    'zoom-in': () => zoomBy(1.2),
    'zoom-out': () => zoomBy(1 / 1.2),
    'zoom-reset': () => zoomBy(1 / state.camera.scale),
    play: togglePlay,
    'step-back': () => setStep(state.step - 1),
    'step-next': () => setStep(state.step + 1),
    'preview-failure': previewFailure,
    'apply-failure': () => { state.failure = state.previewFailure; state.previewFailure = null; render(); announce('Failure applied to this rehearsal only.'); },
    'restore-failure': () => { state.failure = null; state.previewFailure = null; render(); announce('Rehearsal restored.'); },
    'copy-evidence': copyEvidence,
    'review-list': () => { state.reviewId = null; state.fixPreview = false; renderSidecar(); },
    'next-finding': () => { const items = findings(); if (!items.length) return; const index = items.findIndex((item) => item.id === state.reviewId); state.reviewId = items[(index + 1) % items.length].id; state.selectedId = items[(index + 1) % items.length].target; state.panelOpen = true; render(); },
    'preview-fix': () => { state.fixPreview = true; renderSidecar(); },
    'cancel-fix': () => { state.fixPreview = false; renderSidecar(); },
    'apply-fix': () => {
      const finding = findings().find((item) => item.id === state.reviewId);
      const node = finding && nodeById(finding.target);
      if (!node || finding.id !== 'database-replicas') return toast('This finding changed. Review it again.');
      commit(() => { node.replicas = 2; state.fixPreview = false; state.reviewId = null; }, 'Modeled replicas set to 2. No infrastructure was changed.');
    },
    'save-owner': () => { const owner = byId('decision-owner')?.value.trim(); if (!owner) { byId('decision-owner')?.focus(); return toast('Name the person or team responsible.'); } commit(() => { state.data.decisionOwner = owner; state.reviewId = null; }, 'Decision owner recorded.'); },
    'walk-back': () => { if (state.walkPath.length > 1) { state.walkPath.pop(); state.step = state.walkPath.length - 1; renderStage(); renderDock(); renderSidecar(); } },
    'walk-next': () => { const choices = currentPage().edges.filter((edge) => edge.from === state.walkPath.at(-1)); if (choices.length === 1) walkEdge(choices[0].id); else { state.panelOpen = true; render(); announce(choices.length ? 'Choose a branch in the context panel.' : 'This path is complete.'); } },
    'walk-reset': () => { state.walkPath = [currentPage().nodes[0]?.id].filter(Boolean); state.step = 0; renderStage(); renderDock(); renderSidecar(); },
    decisions: openDecisions,
    'inspect-events': () => { switchPage('checkout'); selectNode('events'); },
    snapshots: openSnapshots,
    'save-checkpoint': saveCheckpoint,
    present: enterPresentation,
    'exit-present': exitPresentation,
    'scene-back': () => { if (state.scene > 0) { state.scene -= 1; renderScene(); } },
    'scene-next': () => { if (state.scene < 2) { state.scene += 1; renderScene(); } },
    share: openShare,
    download: downloadExport,
    guide: () => openNotebookDialog('A few small shortcuts.', 'BUILT FOR EXPLORING', `<p>Everything here uses example data. Select or drag a component, follow a request, rehearse a database failure, and preview a Review fix. Undo returns you to the previous version.</p><div class="shortcut-grid"><span>Design / Traffic / Review</span><kbd>1 / 2 / 3</kbd><span>Find, add, or run a command</span><kbd>⌘ / Ctrl K</kbd><span>Add a component or connected chain</span><kbd>/</kbd><span>Undo the last change</span><kbd>⌘ / Ctrl Z</kbd><span>Present the story</span><kbd>4</kbd><span>Play or pause in Traffic</span><kbd>Space</kbd><span>Cancel the current interaction</span><kbd>Esc</kbd></div><p>Drag empty canvas to pan. Zoom with the bottom-right controls or Ctrl/⌘ + wheel. Each page keeps its place while you explore.</p><button class="button" data-action="reset-confirm">Reset this prototype notebook</button>`),
    'reset-confirm': () => openNotebookDialog('Start fresh?', 'RESET THE EXAMPLE', `<p>This removes only your V5 prototype edits and checkpoints from this browser. Your production ConduitCraft diagrams and other files are not affected. Export the prototype first if you want to keep it.</p><div class="panel-actions"><button class="button" data-action="close-dialog">Keep my changes</button><button class="button danger" data-action="reset-demo">Reset prototype</button></div>`),
    'reset-demo': () => { closeDialogs(); stopPlayback(); state.data = clone(initialData); state.snapshots = []; state.history = []; state.cameras.clear(); persist(); switchPage('checkout'); toast('The example is fresh again.'); },
  };

  document.addEventListener('click', (event) => {
    const action = event.target.closest('[data-action]');
    if (action && !action.disabled) { actions[action.dataset.action]?.(); return; }
    const page = event.target.closest('[data-page]');
    if (page) { switchPage(page.dataset.page); return; }
    const lens = event.target.closest('button[data-lens]');
    if (lens) { setLens(lens.dataset.lens); return; }
    const node = event.target.closest('[data-node]');
    if (node) { selectNode(node.dataset.node); return; }
    const edge = event.target.closest('[data-edge]');
    if (edge) { selectEdge(edge.dataset.edge); return; }
    const tab = event.target.closest('[data-panel-tab]');
    if (tab) { state.panelTab = tab.dataset.panelTab; renderSidecar(); document.querySelector(`[data-panel-tab="${state.panelTab}"]`)?.focus(); return; }
    const step = event.target.closest('[data-step]');
    if (step) { setStep(Number(step.dataset.step)); return; }
    const finding = event.target.closest('[data-finding]');
    if (finding) { state.reviewId = finding.dataset.finding; state.fixPreview = false; state.selectedId = findings().find((item) => item.id === state.reviewId)?.target; renderStage(); renderSidecar(); return; }
    const scope = event.target.closest('[data-scope]');
    if (scope) { state.scope = scope.dataset.scope; updateComposer(); byId('composer-input').focus(); return; }
    const result = event.target.closest('[data-result]');
    if (result) { activateResult(Number(result.dataset.result)); return; }
    const walk = event.target.closest('[data-walk-edge]');
    if (walk) { walkEdge(walk.dataset.walkEdge); return; }
    const snapshot = event.target.closest('[data-restore-snapshot]');
    if (snapshot) {
      const record = state.snapshots.find((item) => item.id === snapshot.dataset.restoreSnapshot);
      if (!record) return;
      closeDialogs();
      stopPlayback();
      commit(() => { state.data = clone(record.data); state.pageId = state.data.pages[0].id; state.selectedId = null; state.selectedEdgeId = null; state.lens = 'design'; state.panelOpen = false; state.failure = null; state.previewFailure = null; state.reviewId = null; }, 'Checkpoint restored.');
      fitDiagram();
      return;
    }
    const legend = event.target.closest('[data-tone]');
    if (legend) {
      state.legendTone = state.legendTone === legend.dataset.tone ? null : legend.dataset.tone;
      document.querySelectorAll('[data-tone]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.tone === state.legendTone)));
      renderStage();
    }
  });

  document.addEventListener('change', (event) => {
    const field = event.target;
    if (field.dataset.nodeField) {
      const node = selectedNode();
      if (!node) return;
      const property = field.dataset.nodeField;
      const value = property === 'replicas' ? Math.max(1, Math.min(12, Number(field.value) || 1)) : field.value.trim();
      if (property === 'name' && !value) { field.value = node.name; return toast('A component needs a name.'); }
      if (node[property] !== value) commit(() => { node[property] = value; }, 'Component updated.', true);
    }
    if (field.dataset.edgeField) {
      const edge = currentPage().edges.find((item) => item.id === state.selectedEdgeId);
      if (edge && edge.label !== field.value.trim()) commit(() => { edge.label = field.value.trim(); }, 'Connection updated.', true);
    }
    if (field.id === 'scenario-select') { state.routeId = field.value; setStep(0); }
  });

  byId('composer-input').addEventListener('input', updateComposer);
  byId('composer-input').addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Enter') { event.preventDefault(); if (draftChain) createChain(); else activateResult(state.resultIndex); }
    if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      if (!state.resultActions.length) return;
      state.resultIndex = (state.resultIndex + (event.key === 'ArrowDown' ? 1 : -1) + state.resultActions.length) % state.resultActions.length;
      document.querySelectorAll('[data-result]').forEach((button) => button.classList.toggle('focused', Number(button.dataset.result) === state.resultIndex));
      const activeResult = document.querySelector(`[data-result="${state.resultIndex}"]`);
      activeResult?.scrollIntoView({ block: 'nearest' });
      byId('composer-selection').textContent = activeResult?.textContent || '';
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Escape' && dialogs().length) {
      event.preventDefault();
      closeDialog(dialogs().at(-1));
      return;
    }
    if (event.key === 'Escape' && !dialogs().length) {
      if (state.presenting) { exitPresentation(); return; }
      if (state.connecting) { actions['select-tool'](); return; }
      if (state.previewFailure) { state.previewFailure = null; render(); return; }
      if (byId('app-shell').classList.contains('nav-open')) { byId('app-shell').classList.remove('nav-open'); return; }
      if (state.panelOpen) { setPanel(false); return; }
    }
    if (dialogs().length || event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    if (event.target.closest('[role="tab"]') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      const tabs = [...event.target.closest('[role="tablist"]').querySelectorAll('[role="tab"]')];
      const index = tabs.indexOf(event.target);
      const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      event.preventDefault();
      const next = tabs[nextIndex];
      const nextPage = next.dataset.page;
      const nextPanel = next.dataset.panelTab;
      next.click();
      document.querySelector(nextPage ? `.page-tab[data-page="${CSS.escape(nextPage)}"]` : `[data-panel-tab="${nextPanel}"]`)?.focus();
      return;
    }
    if (event.target.closest('[data-edge]') && ['Enter', ' '].includes(event.key)) { event.preventDefault(); selectEdge(event.target.closest('[data-edge]').dataset.edge); return; }
    const modified = event.ctrlKey || event.metaKey;
    if (modified && event.key.toLowerCase() === 'k') { event.preventDefault(); openComposer('commands'); return; }
    if (modified && event.key.toLowerCase() === 'f') { event.preventDefault(); openComposer('find'); return; }
    if (modified && event.key.toLowerCase() === 'z') { event.preventDefault(); undo(); return; }
    if (modified || event.altKey) return;
    if (state.presenting) {
      if (event.key === 'ArrowRight') { event.preventDefault(); actions['scene-next'](); }
      if (event.key === 'ArrowLeft') { event.preventDefault(); actions['scene-back'](); }
      return;
    }
    if (event.key === '/') { event.preventDefault(); openComposer('add'); }
    if (['1', '2', '3'].includes(event.key)) { event.preventDefault(); setLens({ 1: 'design', 2: 'traffic', 3: 'review' }[event.key]); }
    if (event.key === '4') { event.preventDefault(); enterPresentation(); }
    if (event.key === '?') { event.preventDefault(); actions.guide(); }
    if (event.key === ' ' && state.lens === 'traffic' && !event.target.closest('button, a, [role="button"]')) { event.preventDefault(); currentPage().kind === 'flowchart' ? actions['walk-next']() : togglePlay(); }
  });

  const viewport = byId('stage-viewport');
  viewport.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || state.connecting || event.target.closest('[data-edge]')) return;
    const target = event.target.closest('.node');
    if (target && state.lens !== 'design') return;
    const node = target ? nodeById(target.dataset.node) : null;
    pointerGesture = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false, camera: { ...state.camera }, node, nodeX: node?.x, nodeY: node?.y, before: node ? snapshotForUndo() : null };
    viewport.setPointerCapture(event.pointerId);
  });
  viewport.addEventListener('pointermove', (event) => {
    if (!pointerGesture || event.pointerId !== pointerGesture.pointerId) return;
    const deltaX = event.clientX - pointerGesture.startX;
    const deltaY = event.clientY - pointerGesture.startY;
    if (Math.hypot(deltaX, deltaY) < 5 && !pointerGesture.moved) return;
    pointerGesture.moved = true;
    if (pointerGesture.node) {
      pointerGesture.node.x = Math.max(0, pointerGesture.nodeX + deltaX / state.camera.scale);
      pointerGesture.node.y = Math.max(40, pointerGesture.nodeY + deltaY / state.camera.scale);
      const element = byId(`node-${pointerGesture.node.id}`);
      element.style.left = `${pointerGesture.node.x}px`;
      element.style.top = `${pointerGesture.node.y}px`;
      renderWires();
    } else {
      viewport.classList.add('panning');
      state.camera.panX = pointerGesture.camera.panX + deltaX;
      state.camera.panY = pointerGesture.camera.panY + deltaY;
      applyCamera();
    }
  });
  const endPointer = (event) => {
    if (!pointerGesture || event.pointerId !== pointerGesture.pointerId) return;
    const gesture = pointerGesture;
    pointerGesture = null;
    viewport.classList.remove('panning');
    if (event.type === 'pointercancel') {
      if (gesture.node) { gesture.node.x = gesture.nodeX; gesture.node.y = gesture.nodeY; renderStage(); }
      else { state.camera = gesture.camera; applyCamera(); }
      return;
    }
    if (gesture.moved && gesture.node) {
      state.history.push(gesture.before);
      if (state.history.length > 30) state.history.shift();
      state.selectedId = gesture.node.id;
      persist(); render();
    }
    if (!gesture.moved && gesture.node) selectNode(gesture.node.id);
  };
  viewport.addEventListener('pointerup', endPointer);
  viewport.addEventListener('pointercancel', endPointer);
  viewport.addEventListener('wheel', (event) => {
    event.preventDefault();
    if (event.ctrlKey || event.metaKey) {
      const rect = viewport.getBoundingClientRect();
      zoomBy(Math.exp(-event.deltaY * .007), { x: event.clientX - rect.left, y: event.clientY - rect.top });
    } else {
      state.camera.panX -= event.deltaX;
      state.camera.panY -= event.deltaY;
      applyCamera();
    }
  }, { passive: false });

  document.querySelectorAll('dialog').forEach((dialog) => dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeDialog(dialog);
  }));
  document.addEventListener('visibilitychange', () => { if (document.hidden) { stopPlayback(); renderDock(); renderWires(); } });
  reducedMotion.addEventListener('change', renderWires);
  new ResizeObserver(() => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      if (!viewport.clientWidth || !viewport.clientHeight) return;
      if (state.presenting || state.camera.scale === 1 && state.camera.panX === 0 && state.camera.panY === 0) fitDiagram();
      else applyCamera();
    });
  }).observe(viewport);
  narrowScreen.addEventListener('change', () => { state.panelOpen = !narrowScreen.matches && Boolean(selectedNode()); render(); requestAnimationFrame(fitDiagram); });

  restoreLocal();
  const params = new URLSearchParams(location.search);
  if (params.get('theme') === 'dark') document.documentElement.dataset.theme = 'dark';
  if (state.data.pages.some((page) => page.id === params.get('page'))) state.pageId = params.get('page');
  if (!nodeById(state.selectedId)) state.selectedId = null;
  if (['design', 'traffic', 'review'].includes(params.get('lens'))) state.lens = params.get('lens');
  if (state.lens !== 'design') state.panelOpen = true;
  render();
  document.fonts.ready.then(() => requestAnimationFrame(fitDiagram));
  if (params.has('welcome')) showDialog('home-dialog');
})();
