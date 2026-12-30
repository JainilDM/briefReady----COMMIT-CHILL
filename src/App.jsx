import React, { useState, useEffect, useRef, useMemo } from 'react';
import { supabase } from './lib/supabase';
import {
  requestBackendAnalysis,
  saveBriefToSupabase,
  getSavedBriefs,
  deleteSavedBrief,
} from './lib/api';
import {
  Shield,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  CircleDashed,
  ArrowRight,
  LogIn,
  LogOut,
  User,
  FileText,
  CheckSquare,
  Square,
  Edit3,
  Check,
  X,
  RefreshCw,
  Layers,
  MessageSquare,
  Clock,
  Lock,
  Copy,
  Zap
} from 'lucide-react';

// ============================================================================
// CONSTANTS & SAMPLE DATA
// ============================================================================

const PEXELS_IMAGES = {
  heroWorkspace:
    'https://images.pexels.com/photos/3184291/pexels-photo-3184291.jpeg?auto=compress&cs=tinysrgb&w=1200',
  codeDesk:
    'https://images.pexels.com/photos/1181244/pexels-photo-1181244.jpeg?auto=compress&cs=tinysrgb&w=1200',
  teamCollab:
    'https://images.pexels.com/photos/3184465/pexels-photo-3184465.jpeg?auto=compress&cs=tinysrgb&w=1200',
  planningTable:
    'https://images.pexels.com/photos/3183150/pexels-photo-3183150.jpeg?auto=compress&cs=tinysrgb&w=1200',
  minimalStudio:
    'https://images.pexels.com/photos/1181467/pexels-photo-1181467.jpeg?auto=compress&cs=tinysrgb&w=1200',
  wireframeSketch:
    'https://images.pexels.com/photos/196644/pexels-photo-196644.jpeg?auto=compress&cs=tinysrgb&w=1200',
};

const SAMPLE_REQUESTS = [
  {
    id: 'redesign',
    label: 'Vague Website Redesign',
    text: `Hey! We need a modern, super clean website redesign for our consulting firm ASAP. Right now it feels dated. We probably need a few pages (Home, About, Services, Contact) and maybe a client portal with custom login and billing. Keep the budget cheap since we're a small team, and we want it live very soon—ideally before our conference. Make it look similar to Stripe or Linear. Let's start fast!`,
  },
  {
    id: 'mvp',
    label: 'Rushed Mobile MVP',
    text: `Hi team, looking to build a nice mobile app MVP for local dog walkers. Needs real-time GPS tracking, in-app chat, and automated payouts. Timeline is flexible, though our investors want a working beta ASAP. We haven't finalized the logo or copy yet, so just use something clean for now. Budget is tight, hoping to keep it reasonable.`,
  },
  {
    id: 'brand',
    label: 'Ambiguous Brand Refresh',
    text: `We want a fresh brand identity and a simple landing page for our coastal coffee roastery "Tide & Bean". It should feel premium yet cozy, with a few social templates. Launch is soon, maybe next month? Not sure on exact deliverables yet, let's keep it flexible and affordable.`,
  },
];

const VAGUE_LEXICON = [
  { word: 'asap', reason: 'No concrete deadline or target date specified.' },
  { word: 'soon', reason: 'Relative timeframe; needs an exact calendar date.' },
  { word: 'modern', reason: 'Subjective aesthetic term; requires visual references.' },
  { word: 'clean', reason: 'Subjective style descriptor; needs layout examples.' },
  { word: 'nice', reason: 'Too broad to scope design or UX expectations.' },
  { word: 'cheap', reason: 'No numeric budget range or cap provided.' },
  { word: 'tight', reason: 'Budget constraint is unquantified.' },
  { word: 'reasonable', reason: 'Subjective pricing expectation; needs a dollar range.' },
  { word: 'affordable', reason: 'Undefined budget ceiling.' },
  { word: 'few pages', reason: 'Exact page count and content structure are unconfirmed.' },
  { word: 'few', reason: 'Quantity is unspecified.' },
  { word: 'maybe', reason: 'Indicates unconfirmed scope that could cause scope creep.' },
  { word: 'probably', reason: 'Uncertain requirement; needs explicit yes/no.' },
  { word: 'similar to', reason: 'Broad benchmark; clarify which specific features or visuals.' },
  { word: 'fast', reason: 'Undefined velocity or delivery milestone.' },
  { word: 'flexible', reason: 'Open-ended constraint; needs boundaries to schedule work.' },
  { word: 'simple', reason: 'Complexity is subjective; define exact functionality.' },
  { word: 'premium', reason: 'Subjective brand tone; needs moodboard alignment.' },
  { word: 'not sure', reason: 'Client uncertainty—must be locked before kickoff.' },
];

// ============================================================================
// DYNAMIC CLIENT-SIDE ANALYZER
// ============================================================================

function analyzeClientRequest(rawText) {
  const text = rawText.trim();
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const lower = text.toLowerCase();

  // 1. Detect vague matches with positions
  const vagueMatches = [];
  VAGUE_LEXICON.forEach((entry) => {
    const regex = new RegExp(`\\b(${entry.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})\\b`, 'gi');
    let match;
    while ((match = regex.exec(text)) !== null) {
      const sentence =
        sentences.find((s) => s.toLowerCase().includes(match[0].toLowerCase())) || text;
      vagueMatches.push({
        id: `vague-${match.index}-${match[0].toLowerCase()}`,
        term: match[0],
        index: match.index,
        length: match[0].length,
        reason: entry.reason,
        quote: sentence,
      });
    }
  });

  // Sort by position and deduplicate overlapping spans
  vagueMatches.sort((a, b) => a.index - b.index);
  const uniqueVague = [];
  let lastEnd = -1;
  for (const m of vagueMatches) {
    if (m.index >= lastEnd) {
      uniqueVague.push(m);
      lastEnd = m.index + m.length;
    }
  }

  // 2. Build Structured Brief Points (Confirmed, Unclear, Missing)
  const items = [];

  // Helper to find first sentence matching any keyword
  const findQuoteFor = (keywords) => {
    for (const s of sentences) {
      const sl = s.toLowerCase();
      if (keywords.some((k) => sl.includes(k))) {
        return s;
      }
    }
    return null;
  };

  // --- Project Goal / Core Deliverable (Confirmed if quote found) ---
  const goalQuote = findQuoteFor([
    'website',
    'redesign',
    'app',
    'mvp',
    'brand',
    'landing page',
    'portal',
    'store',
    'platform',
    'build',
    'need',
  ]);
  if (goalQuote) {
    items.push({
      id: 'item-goal',
      category: 'Project Goal',
      status: 'Confirmed',
      summary: 'Core deliverable explicitly requested by the client.',
      value: goalQuote.length > 90 ? goalQuote.slice(0, 87) + '...' : goalQuote,
      quote: goalQuote,
      linkedTerms: [],
    });
  } else {
    items.push({
      id: 'item-goal',
      category: 'Project Goal',
      status: 'Missing',
      summary: 'No clear primary deliverable or project type stated.',
      value: 'To be confirmed',
      quote: null,
      linkedTerms: [],
    });
  }

  // --- Specific Features / Pages ---
  const featureQuote = findQuoteFor([
    'home',
    'about',
    'services',
    'contact',
    'gps',
    'chat',
    'payout',
    'login',
    'billing',
    'templates',
    'dashboard',
  ]);
  if (featureQuote) {
    const hasUncertainty = /\b(maybe|probably|not sure|few)\b/i.test(featureQuote);
    items.push({
      id: 'item-features',
      category: 'Scope & Features',
      status: hasUncertainty ? 'Unclear' : 'Confirmed',
      summary: hasUncertainty
        ? 'Features are mentioned with tentative language ("maybe" / "probably").'
        : 'Specific functional features or pages were explicitly named.',
      value: hasUncertainty ? 'Tentative feature list — needs lock-in' : 'Explicitly listed in request',
      quote: featureQuote,
      linkedTerms: uniqueVague
        .filter((v) => featureQuote.toLowerCase().includes(v.term.toLowerCase()))
        .map((v) => v.term.toLowerCase()),
    });
  } else {
    items.push({
      id: 'item-features',
      category: 'Scope & Features',
      status: 'Missing',
      summary: 'Exact pages, user flows, or feature list not specified.',
      value: 'To be confirmed',
      quote: null,
      linkedTerms: [],
    });
  }

  // --- Timeline ---
  const timelineQuote = findQuoteFor([
    'asap',
    'soon',
    'week',
    'month',
    'deadline',
    'conference',
    'launch',
    'fast',
    'flexible',
    'date',
  ]);
  if (timelineQuote) {
    const hasExactDate = /\b(\d{1,2}\s?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|q[1-4]|202\d|\d+\s?weeks?)\b/i.test(
      timelineQuote
    );
    items.push({
      id: 'item-timeline',
      category: 'Timeline & Deadline',
      status: hasExactDate ? 'Confirmed' : 'Unclear',
      summary: hasExactDate
        ? 'Concrete timeline reference provided.'
        : 'Urgency is mentioned without a fixed launch date.',
      value: hasExactDate ? 'Specific timeframe stated' : 'Ambiguous urgency — needs exact date',
      quote: timelineQuote,
      linkedTerms: uniqueVague
        .filter((v) => timelineQuote.toLowerCase().includes(v.term.toLowerCase()))
        .map((v) => v.term.toLowerCase()),
    });
  } else {
    items.push({
      id: 'item-timeline',
      category: 'Timeline & Deadline',
      status: 'Missing',
      summary: 'No target launch date or milestone schedule mentioned.',
      value: 'To be confirmed',
      quote: null,
      linkedTerms: [],
    });
  }

  // --- Budget ---
  const budgetQuote = findQuoteFor([
    '$',
    'budget',
    'cheap',
    'tight',
    'reasonable',
    'affordable',
    'cost',
    'price',
    'usd',
    'inr',
  ]);
  if (budgetQuote) {
    const hasNumber = /\$\s?\d+|\d+\s?(k|usd|eur|inr)/i.test(budgetQuote);
    items.push({
      id: 'item-budget',
      category: 'Budget Range',
      status: hasNumber ? 'Confirmed' : 'Unclear',
      summary: hasNumber
        ? 'Numeric budget figure stated in request.'
        : 'Qualitative budget terms used without a numeric range.',
      value: hasNumber ? 'Numeric budget stated' : 'Unquantified budget expectation',
      quote: budgetQuote,
      linkedTerms: uniqueVague
        .filter((v) => budgetQuote.toLowerCase().includes(v.term.toLowerCase()))
        .map((v) => v.term.toLowerCase()),
    });
  } else {
    items.push({
      id: 'item-budget',
      category: 'Budget Range',
      status: 'Missing',
      summary: 'No budget ceiling or pricing model mentioned.',
      value: 'To be confirmed',
      quote: null,
      linkedTerms: [],
    });
  }

  // --- Design Direction ---
  const designQuote = findQuoteFor([
    'modern',
    'clean',
    'similar to',
    'stripe',
    'linear',
    'premium',
    'cozy',
    'nice',
    'logo',
  ]);
  if (designQuote) {
    items.push({
      id: 'item-design',
      category: 'Visual & Brand Direction',
      status: 'Unclear',
      summary: 'Subjective style adjectives require concrete visual sign-off.',
      value: 'Subjective aesthetic cues — needs moodboard',
      quote: designQuote,
      linkedTerms: uniqueVague
        .filter((v) => designQuote.toLowerCase().includes(v.term.toLowerCase()))
        .map((v) => v.term.toLowerCase()),
    });
  } else {
    items.push({
      id: 'item-design',
      category: 'Visual & Brand Direction',
      status: 'Missing',
      summary: 'No brand guidelines, references, or visual style provided.',
      value: 'To be confirmed',
      quote: null,
      linkedTerms: [],
    });
  }

  // --- Content & Assets (Usually Missing) ---
  const contentQuote = findQuoteFor(['copy', 'logo', 'assets', 'photos', 'content']);
  items.push({
    id: 'item-assets',
    category: 'Content & Brand Assets',
    status: contentQuote ? 'Unclear' : 'Missing',
    summary: contentQuote
      ? 'Assets are mentioned as incomplete or placeholder.'
      : 'Ownership of copywriting, imagery, and brand assets is not stated.',
    value: contentQuote ? 'Assets not finalized' : 'To be confirmed',
    quote: contentQuote || null,
    linkedTerms: [],
  });

  // 3. Contradiction Detection
  const contradictions = [];
  const hasUrgency = /\b(asap|soon|fast|rushed)\b/i.test(lower);
  const hasFlexible = /\b(flexible|maybe next month)\b/i.test(lower);
  const hasLowBudget = /\b(cheap|tight|affordable|reasonable)\b/i.test(lower);
  const hasComplexScope = /\b(portal|billing|gps|real-time|payouts|custom login|chat)\b/i.test(lower);

  if (hasUrgency && hasComplexScope) {
    contradictions.push({
      id: 'contra-speed-scope',
      title: 'Timeline vs. Technical Complexity',
      detail:
        'Request asks for rapid delivery ("ASAP" / "soon") alongside custom engineering features (e.g., portals, real-time tracking, or billing). Recommend phasing into MVP + Phase 2.',
    });
  }
  if (hasLowBudget && hasComplexScope) {
    contradictions.push({
      id: 'contra-budget-scope',
      title: 'Budget Constraint vs. Custom Scope',
      detail:
        'Low-budget language ("cheap" / "tight") conflicts with custom backend or multi-feature requirements. Clarify must-have vs. nice-to-have items.',
    });
  }
  if (hasUrgency && hasFlexible) {
    contradictions.push({
      id: 'contra-urgency-flex',
      title: 'Conflicting Timeline Signals',
      detail:
        'Message mentions both "flexible" timing and "ASAP" urgency. Lock down a single hard launch date.',
    });
  }

  // 4. Client Questions with Quick Answer Choices
  const questions = [
    {
      id: 'q-timeline',
      targetItemId: 'item-timeline',
      category: 'Timeline & Deadline',
      question: 'What is the exact target launch date or delivery window?',
      choices: ['Within 1 week', 'A fixed date', '2–4 weeks', 'Flexible'],
    },
    {
      id: 'q-budget',
      targetItemId: 'item-budget',
      category: 'Budget Range',
      question: 'What budget range or billing structure are you comfortable with?',
      choices: ['Under $1,500', '$1,500 – $5,000', 'Fixed milestone', 'Hourly'],
    },
    {
      id: 'q-deliverables',
      targetItemId: 'item-features',
      category: 'Scope & Features',
      question: 'Which deliverable scope should we lock in for Phase 1?',
      choices: ['Landing page only', 'Full 5-page site', 'Design + Dev', 'Interactive MVP'],
    },
    {
      id: 'q-assets',
      targetItemId: 'item-assets',
      category: 'Content & Brand Assets',
      question: 'Who will provide the final copy, logo, and imagery?',
      choices: ['Client provides all', 'Need copywriting', 'Use stock + AI draft', 'Brand kit ready'],
    },
  ];

  // 5. Actionable Checklist
  const checklist = [
    { id: 'chk-1', label: 'Confirm exact launch date & review milestones', done: false },
    { id: 'chk-2', label: 'Lock Phase 1 vs. Phase 2 feature scope', done: false },
    { id: 'chk-3', label: 'Approve budget range and 50% deposit terms', done: false },
    { id: 'chk-4', label: 'Collect brand assets, domain access, and copy', done: false },
    { id: 'chk-5', label: 'Send finalized BriefReady summary for client sign-off', done: false },
  ];

  return {
    originalText: text,
    vagueMatches: uniqueVague,
    items,
    contradictions,
    questions,
    checklist,
    analyzedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

// ============================================================================
// THREE.JS OCEAN WAVE BACKGROUND COMPONENT
// ============================================================================

function OceanWaveCanvas() {
  const containerRef = useRef(null);

  useEffect(() => {
    let animationFrameId;
    let renderer;
    let scene;
    let camera;
    let cleanupListeners = () => {};

    const initThree = () => {
      if (!window.THREE || !containerRef.current) return;
      const THREE = window.THREE;
      const container = containerRef.current;

      const width = container.clientWidth || window.innerWidth;
      const height = container.clientHeight || 520;

      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 1000);
      camera.position.set(0, 3.2, 7.5);
      camera.lookAt(0, 0, 0);

      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      // Minimalist light-ocean-blue wireframe plane
      const planeGeo = new THREE.PlaneGeometry(18, 12, 34, 24);
      const planeMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        wireframe: true,
        transparent: true,
        opacity: 0.22,
      });
      const waveMesh = new THREE.Mesh(planeGeo, planeMat);
      waveMesh.rotation.x = -Math.PI / 2.35;
      scene.add(waveMesh);

      // Subtle floating ocean particles
      const particleCount = 110;
      const particleGeo = new THREE.BufferGeometry();
      const positions = new Float32Array(particleCount * 3);
      for (let i = 0; i < particleCount; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 16;
        positions[i * 3 + 1] = (Math.random() - 0.5) * 5;
        positions[i * 3 + 2] = (Math.random() - 0.5) * 10;
      }
      particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const particleMat = new THREE.PointsMaterial({
        color: 0x0284c7,
        size: 0.07,
        transparent: true,
        opacity: 0.45,
      });
      const particles = new THREE.Points(particleGeo, particleMat);
      scene.add(particles);

      const mouse = { x: 0, y: 0, targetX: 0, targetY: 0 };
      const onPointerMove = (e) => {
        mouse.targetX = (e.clientX / window.innerWidth - 0.5) * 1.4;
        mouse.targetY = (e.clientY / window.innerHeight - 0.5) * 0.9;
      };

      const onResize = () => {
        if (!containerRef.current || !renderer || !camera) return;
        const w = containerRef.current.clientWidth || window.innerWidth;
        const h = containerRef.current.clientHeight || 520;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('resize', onResize);

      cleanupListeners = () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('resize', onResize);
      };

      const posAttr = planeGeo.attributes.position;
      const baseZ = new Float32Array(posAttr.count);
      for (let i = 0; i < posAttr.count; i++) {
        baseZ[i] = posAttr.getZ(i);
      }

      let clock = 0;
      const animate = () => {
        animationFrameId = requestAnimationFrame(animate);
        clock += 0.014;

        mouse.x += (mouse.targetX - mouse.x) * 0.05;
        mouse.y += (mouse.targetY - mouse.y) * 0.05;

        for (let i = 0; i < posAttr.count; i++) {
          const x = posAttr.getX(i);
          const y = posAttr.getY(i);
          const wave =
            Math.sin(x * 0.65 + clock) * 0.35 +
            Math.cos(y * 0.55 + clock * 0.85) * 0.25;
          posAttr.setZ(i, baseZ[i] + wave);
        }
        posAttr.needsUpdate = true;

        waveMesh.rotation.z = mouse.x * 0.12;
        camera.position.x = mouse.x * 0.9;
        camera.position.y = 3.2 - mouse.y * 0.5;
        camera.lookAt(0, 0, 0);

        particles.rotation.y = clock * 0.04 + mouse.x * 0.08;
        renderer.render(scene, camera);
      };

      animate();
    };

    if (window.THREE) {
      initThree();
    } else {
      const existing = document.getElementById('threejs-cdn-script');
      if (!existing) {
        const script = document.createElement('script');
        script.id = 'threejs-cdn-script';
        script.src = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
        script.async = true;
        script.onload = initThree;
        document.body.appendChild(script);
      } else {
        existing.addEventListener('load', initThree);
      }
    }

    return () => {
      cancelAnimationFrame(animationFrameId);
      cleanupListeners();
      if (renderer) {
        renderer.dispose();
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="absolute inset-0 w-full h-full pointer-events-none overflow-hidden"
    />
  );
}

// ============================================================================
// SAFE PEXELS IMAGE WITH OCEAN GRADIENT FALLBACK
// ============================================================================

function SafePexelsImage({ src, alt, className = '' }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`bg-gradient-to-br from-[#bae6fd] via-[#e0f2fe] to-[#7dd3fc] flex items-center justify-center text-[#0c4a6e]/60 text-xs p-4 ${className}`}
      >
        <span>{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}

// ============================================================================
// AUTH MODAL (SUPABASE AUTH UX)
// ============================================================================

function AuthModal({ isOpen, onClose, user, onAuthSuccess, onSignOut }) {
  const [mode, setMode] = useState('signin'); // 'signin' | 'signup'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (mode === 'signup' && !name.trim()) {
      setError('Please enter your name to create an account.');
      return;
    }
    if (!supabase) {
      setError('Supabase keys missing in .env file.');
      return;
    }

    setSubmitting(true);

    if (mode === 'signup') {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { name: name.trim() } },
      });
      setSubmitting(false);
      if (signUpError) {
        setError(signUpError.message);
        return;
      }
      if (data?.user) {
        onAuthSuccess({
          id: data.user.id,
          name: name.trim(),
          email: data.user.email,
          isGuest: false,
          provider: 'Supabase Auth',
        });
      }
    } else {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      setSubmitting(false);
      if (signInError) {
        setError(signInError.message);
        return;
      }
      if (data?.user) {
        onAuthSuccess({
          id: data.user.id,
          name: data.user.user_metadata?.name || data.user.email.split('@')[0],
          email: data.user.email,
          isGuest: false,
          provider: 'Supabase Auth',
        });
      }
    }

    setName('');
    setEmail('');
    setPassword('');
    onClose();
  };

  const handleGuest = () => {
    onAuthSuccess({
      id: 'guest_session',
      name: 'Guest Freelancer',
      email: 'guest@briefready.local',
      isGuest: true,
      provider: 'Guest Session',
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0c4a6e]/30 backdrop-blur-sm animate-fadeIn">
      <div className="relative w-full max-w-md rounded-2xl bg-white/95 border border-[#bae6fd] shadow-2xl shadow-[#0284c7]/10 p-6 sm:p-8 text-[#0c4a6e]">
        <button
          onClick={onClose}
          aria-label="Close authentication modal"
          className="absolute top-4 right-4 p-2 rounded-lg text-[#0c4a6e]/60 hover:text-[#0c4a6e] hover:bg-[#e6f4fe] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2 mb-2">
          <div className="w-8 h-8 rounded-lg bg-[#e6f4fe] border border-[#bae6fd] flex items-center justify-center text-[#0284c7]">
            <Lock className="w-4 h-4" />
          </div>
          <span className="text-xs uppercase tracking-widest text-[#0284c7]">Supabase Auth</span>
        </div>

        {user ? (
          <div className="space-y-5 mt-4">
            <h2 className="text-lg font-bold">Active Session</h2>
            <div className="p-4 rounded-xl bg-[#f4faff] border border-[#bae6fd] space-y-1 text-xs">
              <p className="font-bold text-sm">{user.name}</p>
              <p className="text-[#0c4a6e]/70">{user.email}</p>
              <p className="text-[#0284c7] pt-1">Mode: {user.isGuest ? 'Guest Access' : 'Authenticated (Supabase)'}</p>
            </div>
            <button
              onClick={() => {
                onSignOut();
                onClose();
              }}
              className="w-full py-3 px-4 rounded-xl bg-[#0c4a6e] text-white text-xs font-bold hover:bg-[#075985] transition-all flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        ) : (
          <>
            <h2 className="text-xl font-bold mb-1">
              {mode === 'signin' ? 'Sign in to BriefReady' : 'Create your workspace'}
            </h2>
            <p className="text-xs text-[#0c4a6e]/70 mb-5">
              Save editable briefs, track client replies, and sync across devices.
            </p>

            <div className="grid grid-cols-2 p-1 rounded-xl bg-[#f4faff] border border-[#bae6fd] mb-5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError('');
                }}
                className={`py-2 rounded-lg transition-all ${
                  mode === 'signin'
                    ? 'bg-white text-[#0284c7] font-bold shadow-sm'
                    : 'text-[#0c4a6e]/70 hover:text-[#0c4a6e]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError('');
                }}
                className={`py-2 rounded-lg transition-all ${
                  mode === 'signup'
                    ? 'bg-white text-[#0284c7] font-bold shadow-sm'
                    : 'text-[#0c4a6e]/70 hover:text-[#0c4a6e]'
                }`}
              >
                Sign Up
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === 'signup' && (
                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-[#0c4a6e]/75 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Jainil Mehta"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#f4faff] border border-[#bae6fd] text-xs focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-[#0c4a6e]/75 mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@studio.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#f4faff] border border-[#bae6fd] text-xs focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]"
                />
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-wider text-[#0c4a6e]/75 mb-1">
                  Password
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#f4faff] border border-[#bae6fd] text-xs focus:outline-none focus:ring-2 focus:ring-[#0ea5e9]"
                />
              </div>

              {error && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold transition-all shadow-md shadow-[#0284c7]/20 flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    Authenticating...
                  </>
                ) : mode === 'signin' ? (
                  'Sign In'
                ) : (
                  'Create Account'
                )}
              </button>
            </form>

            <div className="relative my-5">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-[#bae6fd]" />
              </div>
              <div className="relative flex justify-center text-[11px]">
                <span className="bg-white px-2 text-[#0c4a6e]/60">or</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleGuest}
              className="w-full py-2.5 px-4 rounded-xl bg-[#f4faff] hover:bg-[#e6f4fe] border border-[#bae6fd] text-[#0c4a6e] text-xs font-bold transition-all"
            >
              Continue as guest
            </button>

            <p className="mt-4 text-[10px] text-center text-[#0c4a6e]/55 leading-relaxed">
              Security note: Zero secret keys in frontend. Client uses public Supabase publishable-key-only
              session flow; AI &amp; DB mutations run via server-side API.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// MAIN APPLICATION
// ============================================================================

export default function App() {
  // Navigation: 'overview' | 'paste' | 'review'
  const [activeTab, setActiveTab] = useState('overview');

  // Scroll parallax offset
  const [scrollY, setScrollY] = useState(0);

  // Auth state (persisted in localStorage)
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('briefready_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Paste screen state
  const [requestText, setRequestText] = useState('');
  const [pasteError, setPasteError] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [loadingStep, setLoadingStep] = useState(0);
  const [simulateError, setSimulateError] = useState(false);

  // Review screen state
  const [analysis, setAnalysis] = useState(() => analyzeClientRequest(SAMPLE_REQUESTS[0].text));
  const [savedBriefId, setSavedBriefId] = useState(null);
  const [savedBriefs, setSavedBriefs] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [historyActionError, setHistoryActionError] = useState('');
  const [deletingBriefId, setDeletingBriefId] = useState(null);
  const [historyReloadKey, setHistoryReloadKey] = useState(0);
  const [statusFilter, setStatusFilter] = useState('All'); // 'All' | 'Confirmed' | 'Unclear' | 'Missing'
  const [highlightedTerm, setHighlightedTerm] = useState(null);
  const [showChecklist, setShowChecklist] = useState(false);
  const [editingItemId, setEditingItemId] = useState(null);
  const [editDraft, setEditDraft] = useState('');

  // Pending user-approved change (from Quick Answer Choices or Inline Edit)
  const [pendingChange, setPendingChange] = useState(null);
  const [approvalLog, setApprovalLog] = useState([]);
  const [copiedNotice, setCopiedNotice] = useState(false);

  const loadingMessages = [
    'Scanning vague phrases...',
    'Extracting verbatim quotes...',
    'Checking contradictions & missing scope...',
  ];

  const canViewHistory = Boolean(user && !user.isGuest && user.id);

  // Parallax scroll listener
  useEffect(() => {
    const onScroll = () => setScrollY(window.scrollY || 0);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (activeTab !== 'history' || !canViewHistory) return undefined;

    let cancelled = false;

    getSavedBriefs(user.id)
      .then((briefs) => {
        if (!cancelled) setSavedBriefs(briefs);
      })
      .catch((error) => {
        if (!cancelled) {
          setHistoryError(error?.message || 'Could not load saved briefs. Please try again.');
        }
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, canViewHistory, historyReloadKey, user?.id]);

  // Persist user
  const handleAuthSuccess = (authUser) => {
    setUser(authUser);
    if (activeTab === 'history' && !authUser.isGuest) {
      setHistoryLoading(true);
      setHistoryError('');
      setHistoryActionError('');
      setHistoryReloadKey((key) => key + 1);
    }
    try {
      localStorage.setItem('briefready_user', JSON.stringify(authUser));
    } catch {
      // ignore storage errors
    }
  };

  const handleSignOut = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
    setSavedBriefs([]);
    setHistoryLoading(false);
    setHistoryError('');
    setHistoryActionError('');
    setDeletingBriefId(null);
    try {
      localStorage.removeItem('briefready_user');
    } catch {
      // ignore
    }
  };

  const refreshHistory = () => {
    setHistoryLoading(true);
    setHistoryError('');
    setHistoryActionError('');
    setHistoryReloadKey((key) => key + 1);
  };

  const navigateToTab = (tabId) => {
    if (tabId === 'history' && canViewHistory) refreshHistory();
    setActiveTab(tabId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleHistorySignIn = async () => {
    if (user?.isGuest) await handleSignOut();
    setAuthModalOpen(true);
  };

  const handleOpenSavedBrief = (brief) => {
    const savedAnalysis = brief.analysis_json;
    const items = savedAnalysis?.items || savedAnalysis?.points;

    if (!savedAnalysis || typeof savedAnalysis !== 'object' || !Array.isArray(items)) {
      setHistoryActionError('This saved brief does not contain valid analysis data.');
      return;
    }

    setHistoryActionError('');
    setAnalysis({
      ...savedAnalysis,
      originalText: savedAnalysis.originalText || brief.raw_request || '',
      vagueMatches: Array.isArray(savedAnalysis.vagueMatches) ? savedAnalysis.vagueMatches : [],
      items,
      contradictions: Array.isArray(savedAnalysis.contradictions) ? savedAnalysis.contradictions : [],
      questions: Array.isArray(savedAnalysis.questions) ? savedAnalysis.questions : [],
      checklist: Array.isArray(savedAnalysis.checklist) ? savedAnalysis.checklist : [],
      analyzedAt: savedAnalysis.analyzedAt || 'Previously saved',
    });
    setSavedBriefId(brief.id);
    setPendingChange(null);
    setApprovalLog([]);
    setStatusFilter('All');
    setShowChecklist(false);
    setActiveTab('review');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteSavedBrief = async (brief) => {
    if (!canViewHistory) return;

    setDeletingBriefId(brief.id);
    setHistoryActionError('');
    try {
      const deleted = await deleteSavedBrief(brief.id, user.id);
      if (!deleted) throw new Error('Could not delete this brief. Please try again.');
      setSavedBriefs((current) => current.filter((savedBrief) => savedBrief.id !== brief.id));
      if (savedBriefId === brief.id) setSavedBriefId(null);
    } catch (error) {
      setHistoryActionError(error?.message || 'Could not delete this brief. Please try again.');
    } finally {
      setDeletingBriefId(null);
    }
  };

  // Run analysis from Paste screen
  const handleAnalyse = async () => {
    setPasteError('');
    const trimmed = requestText.trim();

    if (!trimmed) {
      setPasteError('The message box is empty. Paste a client request or choose a sample below.');
      return;
    }
    if (trimmed.length < 20) {
      setPasteError('Please paste a slightly longer client message (at least 20 characters) for accurate quote extraction.');
      return;
    }
    if (trimmed.length > 10000) {
      setPasteError('Message is too long (maximum 10,000 characters). Please trim it down and try again.');
      return;
    }

    setIsAnalyzing(true);
    setLoadingStep(0);

    const t1 = setTimeout(() => setLoadingStep(1), 450);
    const t2 = setTimeout(() => setLoadingStep(2), 900);

    try {
      if (simulateError) {
        throw new Error('Analysis service temporarily unavailable (simulated API error). Please retry.');
      }

      let result;
      try {
        result = await requestBackendAnalysis(trimmed);
      } catch {
        result = analyzeClientRequest(trimmed);
      }

      let newBriefId = null;
      if (user && !user.isGuest) {
        try {
          const saved = await saveBriefToSupabase({
            briefId: null,
            userId: user.id,
            rawRequest: trimmed,
            analysisJson: result,
          });
          newBriefId = saved?.id || null;
        } catch (dbErr) {
          console.warn('Supabase save skipped:', dbErr.message);
        }
      }

      setSavedBriefId(newBriefId);
      setAnalysis(result);
      setPendingChange(null);
      setApprovalLog([]);
      setStatusFilter('All');
      setIsAnalyzing(false);
      setActiveTab('review');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setIsAnalyzing(false);
      setPasteError(err.message || 'Analysis failed. Please try again.');
    } finally {
      clearTimeout(t1);
      clearTimeout(t2);
    }
  };

  // Stage a quick answer choice for explicit user approval
  const handleSelectQuickAnswer = (question, choice) => {
    const targetItem = analysis.items.find((i) => i.id === question.targetItemId);
    setPendingChange({
      targetItemId: question.targetItemId,
      category: question.category,
      previousValue: targetItem ? targetItem.value : 'To be confirmed',
      newValue: choice,
      source: `Quick answer: "${choice}"`,
    });
  };

  // Stage an inline edit for explicit user approval
  const handleStageInlineEdit = (item) => {
    if (!editDraft.trim()) return;
    setPendingChange({
      targetItemId: item.id,
      category: item.category,
      previousValue: item.value,
      newValue: editDraft.trim(),
      source: 'Manual brief edit',
    });
    setEditingItemId(null);
  };

  // Approve staged change
  const handleApproveChange = async () => {
    if (!pendingChange) return;
    const updatedAnalysis = {
      ...analysis,
      items: analysis.items.map((item) =>
        item.id === pendingChange.targetItemId
          ? {
              ...item,
              status: 'Confirmed',
              value: pendingChange.newValue,
              quote: item.quote || `Approved via ${pendingChange.source}`,
              summary: 'Confirmed and approved by user.',
            }
          : item
      ),
    };

    setAnalysis(updatedAnalysis);
    setApprovalLog((prev) => [
      {
        id: Date.now(),
        text: `${pendingChange.category} → "${pendingChange.newValue}"`,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
      ...prev,
    ]);
    setPendingChange(null);

    if (user && !user.isGuest && savedBriefId) {
      try {
        await saveBriefToSupabase({
          briefId: savedBriefId,
          userId: user.id,
          rawRequest: updatedAnalysis.originalText,
          analysisJson: updatedAnalysis,
        });
      } catch (dbErr) {
        console.warn('Supabase update skipped:', dbErr.message);
      }
    }
  };

  const toggleChecklistItem = (id) => {
    setAnalysis((prev) => ({
      ...prev,
      checklist: prev.checklist.map((c) => (c.id === id ? { ...c, done: !c.done } : c)),
    }));
  };

  const handleCopySummary = () => {
    const lines = [
      'BRIEFREADY SUMMARY',
      '==================',
      ...analysis.items.map(
        (i) => `[${i.status.toUpperCase()}] ${i.category}: ${i.value}${i.quote ? ` (Quote: "${i.quote}")` : ''}`
      ),
    ];
    navigator.clipboard?.writeText(lines.join('\n'));
    setCopiedNotice(true);
    setTimeout(() => setCopiedNotice(false), 2000);
  };

  // Render original message with interactive highlighted vague words
  const renderedOriginalMessage = useMemo(() => {
    const { originalText, vagueMatches } = analysis;
    if (!vagueMatches.length) return <span>{originalText}</span>;

    const nodes = [];
    let cursor = 0;

    vagueMatches.forEach((m) => {
      if (m.index > cursor) {
        nodes.push(
          <span key={`txt-${cursor}`}>{originalText.slice(cursor, m.index)}</span>
        );
      }
      const termLower = m.term.toLowerCase();
      const isSelected = highlightedTerm === termLower;

      nodes.push(
        <button
          key={m.id}
          type="button"
          onMouseEnter={() => setHighlightedTerm(termLower)}
          onMouseLeave={() => setHighlightedTerm(null)}
          onClick={() => setHighlightedTerm(isSelected ? null : termLower)}
          title={m.reason}
          className={`inline-block px-1.5 py-0.5 mx-0.5 rounded-md border text-xs transition-all cursor-pointer ${
            isSelected
              ? 'bg-amber-300/80 border-amber-500 text-[#0c4a6e] font-bold scale-105 shadow-sm'
              : 'bg-amber-100/90 border-amber-300 text-amber-900 hover:bg-amber-200'
          }`}
        >
          {originalText.slice(m.index, m.index + m.length)}
        </button>
      );
      cursor = m.index + m.length;
    });

    if (cursor < originalText.length) {
      nodes.push(<span key="txt-end">{originalText.slice(cursor)}</span>);
    }
    return nodes;
  }, [analysis, highlightedTerm]);

  const filteredItems = useMemo(() => {
    if (statusFilter === 'All') return analysis.items;
    return analysis.items.filter((i) => i.status === statusFilter);
  }, [analysis.items, statusFilter]);

  const statusCounts = useMemo(() => {
    return {
      All: analysis.items.length,
      Confirmed: analysis.items.filter((i) => i.status === 'Confirmed').length,
      Unclear: analysis.items.filter((i) => i.status === 'Unclear').length,
      Missing: analysis.items.filter((i) => i.status === 'Missing').length,
    };
  }, [analysis.items]);

  return (
    <div
      className="min-h-screen bg-[#f4faff] text-[#0c4a6e] selection:bg-[#bae6fd] selection:text-[#0c4a6e] overflow-x-hidden"
      style={{ fontFamily: '"Lucida Console", Monaco, monospace' }}
    >
      {/* Global Lucida Console enforcement & smooth micro-animations */}
      <style>{`
        *, *::before, *::after {
          font-family: "Lucida Console", Monaco, monospace !important;
        }
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(6px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fadeIn {
          animation: fadeIn 0.35s ease-out forwards;
        }
      `}</style>

      {/* ====================================================================
          STICKY GLASSMORPHIC NAVBAR
      ==================================================================== */}
      <header className="sticky top-0 z-40 bg-white/80 backdrop-blur-md border-b border-[#bae6fd]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Brand */}
          <button
            onClick={() => {
              setActiveTab('overview');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex items-center gap-2.5 text-left group"
          >
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#0ea5e9] to-[#0284c7] text-white flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <span className="font-bold text-sm sm:text-base tracking-tight block leading-none">
                BriefReady
              </span>
              <span className="text-[10px] text-[#0284c7] tracking-wider">
                CLARITY ENGINE
              </span>
            </div>
          </button>

          {/* Navigation Links */}
          <nav className="hidden md:flex items-center gap-1 bg-[#f4faff] p-1 rounded-xl border border-[#bae6fd]">
            {[
              { id: 'overview', label: 'Overview' },
              { id: 'paste', label: 'Paste Request' },
              { id: 'review', label: 'Review Brief' },
              { id: 'history', label: 'History' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => navigateToTab(tab.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs transition-all ${
                  activeTab === tab.id
                    ? 'bg-white text-[#0284c7] font-bold shadow-sm'
                    : 'text-[#0c4a6e]/75 hover:text-[#0c4a6e]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          {/* Auth Button */}
          <button
            onClick={() => setAuthModalOpen(true)}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#e6f4fe] hover:bg-[#bae6fd]/70 border border-[#bae6fd] text-xs font-bold text-[#0c4a6e] transition-all"
          >
            {user ? (
              <>
                <User className="w-3.5 h-3.5 text-[#0284c7]" />
                <span className="max-w-[90px] sm:max-w-[130px] truncate">{user.name}</span>
              </>
            ) : (
              <>
                <LogIn className="w-3.5 h-3.5 text-[#0284c7]" />
                <span>Sign In</span>
              </>
            )}
          </button>
        </div>

        {/* Mobile Nav Bar */}
        <div className="md:hidden flex items-center justify-around border-t border-[#bae6fd]/60 bg-white/90 px-2 py-1.5">
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'paste', label: 'Paste' },
            { id: 'review', label: 'Review' },
            { id: 'history', label: 'History' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => navigateToTab(tab.id)}
              className={`flex-1 py-2 text-center text-xs rounded-lg transition-all ${
                activeTab === tab.id
                  ? 'bg-[#e6f4fe] text-[#0284c7] font-bold'
                  : 'text-[#0c4a6e]/70'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      {/* ====================================================================
          VIEW 1: OVERVIEW (HERO + THREE.JS + PARALLAX PEXELS SHOWCASE)
      ==================================================================== */}
      {activeTab === 'overview' && (
        <main className="animate-fadeIn">
          {/* Hero Section with Three.js 3D Ocean Wave */}
          <section className="relative overflow-hidden border-b border-[#bae6fd] bg-gradient-to-b from-[#e6f4fe]/70 via-[#f4faff] to-[#f4faff]">
            <OceanWaveCanvas />

            <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pt-16 pb-20 sm:pt-24 sm:pb-28">
              <div className="max-w-3xl">
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/85 backdrop-blur border border-[#bae6fd] text-[11px] text-[#0284c7] mb-6 shadow-sm">
                  <Zap className="w-3.5 h-3.5" />
                  <span>Zero assumptions. Every confirmed point requires a quote.</span>
                </div>

                <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-tight text-[#0c4a6e] mb-5">
                  Turn vague client messages into{' '}
                  <span className="text-[#0284c7]">crystal-clear briefs</span>.
                </h1>

                <p className="text-xs sm:text-sm text-[#0c4a6e]/80 leading-relaxed max-w-2xl mb-8">
                  Paste any messy email, Slack thread, or WhatsApp note. BriefReady highlights
                  ambiguous phrases, labels points Confirmed, Unclear, or Missing, flags
                  contradictions, and gives you one-tap client answer choices.
                </p>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    onClick={() => {
                      setActiveTab('paste');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="px-6 py-3.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold shadow-lg shadow-[#0284c7]/25 transition-all hover:-translate-y-0.5 flex items-center gap-2"
                  >
                    <span>Paste a Request</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => {
                      setActiveTab('review');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="px-6 py-3.5 rounded-xl bg-white/90 hover:bg-white border border-[#bae6fd] text-[#0c4a6e] text-xs font-bold transition-all hover:-translate-y-0.5"
                  >
                    Explore Live Review
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Parallax Visual Showcase Strip (Pexels) */}
          <section className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
              <div>
                <p className="text-[11px] uppercase tracking-widest text-[#0284c7] mb-2">
                  Built for Freelancers &amp; Small Teams
                </p>
                <h2 className="text-xl sm:text-2xl font-bold">
                  Calm, structured scoping from first message to sign-off.
                </h2>
              </div>
              <p className="text-xs text-[#0c4a6e]/70 max-w-sm">
                Every edit and quick-answer update requires explicit user approval—keeping you in
                full control.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  img: PEXELS_IMAGES.heroWorkspace,
                  tag: '01 / PASTE',
                  title: 'Sanitize & Analyse',
                  desc: 'Drop raw client notes with a built-in sensitive-data reminder and instant vague-word detection.',
                  speed: 0.04,
                },
                {
                  img: PEXELS_IMAGES.teamCollab,
                  tag: '02 / REVIEW',
                  title: 'Quote-Backed Clarity',
                  desc: 'Side-by-side split view pairs highlighted ambiguity with Confirmed, Unclear, and Missing labels.',
                  speed: 0.07,
                },
                {
                  img: PEXELS_IMAGES.wireframeSketch,
                  tag: '03 / APPROVE',
                  title: 'Quick Answer Choices',
                  desc: 'Resolve open questions in one tap ("Within 1 week", "Fixed milestone") with approval logs.',
                  speed: 0.05,
                },
              ].map((card, idx) => (
                <div
                  key={idx}
                  style={{
                    transform: `translateY(${Math.min(scrollY * card.speed, 18)}px)`,
                  }}
                  className="group rounded-2xl bg-white/85 backdrop-blur border border-[#bae6fd] overflow-hidden shadow-sm hover:shadow-xl hover:shadow-[#0284c7]/10 transition-all duration-300"
                >
                  <div className="h-48 overflow-hidden relative">
                    <SafePexelsImage
                      src={card.img}
                      alt={card.title}
                      className="w-full h-full group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-white/90 backdrop-blur text-[10px] font-bold text-[#0284c7] border border-[#bae6fd]">
                      {card.tag}
                    </div>
                  </div>
                  <div className="p-5">
                    <h3 className="text-sm font-bold mb-2">{card.title}</h3>
                    <p className="text-xs text-[#0c4a6e]/75 leading-relaxed">{card.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Secondary Parallax Gallery */}
          <section className="bg-[#e6f4fe]/50 border-y border-[#bae6fd] py-16">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-5 space-y-4">
                <span className="text-[11px] uppercase tracking-widest text-[#0284c7]">
                  Three Core Safeguards
                </span>
                <h2 className="text-xl sm:text-2xl font-bold leading-snug">
                  Never start a sprint on "make it modern and cheap ASAP."
                </h2>
                <ul className="space-y-3 text-xs text-[#0c4a6e]/80">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Quote-Verified Confirmations:</strong> Nothing is marked Confirmed
                      without a matching verbatim quote.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Contradiction Alerts:</strong> Automatically flags clashes like tight
                      deadlines vs. custom portal features.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CircleDashed className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                    <span>
                      <strong>Explicit Unknowns:</strong> Missing requirements always read "To be
                      confirmed" until resolved.
                    </span>
                  </li>
                </ul>
              </div>

              <div className="lg:col-span-7 grid grid-cols-2 gap-4">
                <div
                  style={{ transform: `translateY(${Math.min(scrollY * 0.03, 14)}px)` }}
                  className="rounded-2xl overflow-hidden border border-[#bae6fd] h-44 sm:h-56 shadow-sm"
                >
                  <SafePexelsImage
                    src={PEXELS_IMAGES.codeDesk}
                    alt="Minimalist developer desk"
                    className="w-full h-full"
                  />
                </div>
                <div
                  style={{ transform: `translateY(${Math.max(-scrollY * 0.025, -14)}px)` }}
                  className="rounded-2xl overflow-hidden border border-[#bae6fd] h-44 sm:h-56 shadow-sm mt-6"
                >
                  <SafePexelsImage
                    src={PEXELS_IMAGES.planningTable}
                    alt="Team project planning"
                    className="w-full h-full"
                  />
                </div>
              </div>
            </div>
          </section>
        </main>
      )}

      {/* ====================================================================
          VIEW 2: PASTE SCREEN
      ==================================================================== */}
      {activeTab === 'paste' && (
        <main className="max-w-4xl mx-auto px-4 sm:px-6 py-10 sm:py-14 animate-fadeIn">
          <div className="mb-8">
            <span className="text-[11px] uppercase tracking-widest text-[#0284c7]">
              Step 01 / Intake
            </span>
            <h1 className="text-2xl sm:text-3xl font-bold mt-1 mb-2">
              Paste a vague client request
            </h1>
            <p className="text-xs text-[#0c4a6e]/75">
              Drop an email, DM, or call transcript below. We will extract quotes, highlight
              ambiguity, and draft your brief.
            </p>
          </div>

          {/* Sensitive Details Notice */}
          <div className="mb-5 p-4 rounded-2xl bg-[#e6f4fe] border border-[#bae6fd] flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-white text-[#0284c7] flex items-center justify-center shrink-0 border border-[#bae6fd]">
              <Shield className="w-4 h-4" />
            </div>
            <div className="text-xs leading-relaxed">
              <p className="font-bold text-[#0c4a6e]">Remove sensitive details before pasting</p>
              <p className="text-[#0c4a6e]/75 mt-0.5">
                Strip out passwords, API keys, client IDs, and private financials. BriefReady never
                exposes secret keys in the frontend.
              </p>
            </div>
          </div>

          {/* Quick-Fill Sample Chips */}
          <div className="mb-4">
            <span className="block text-[11px] uppercase tracking-wider text-[#0c4a6e]/65 mb-2">
              Try a sample request:
            </span>
            <div className="flex flex-wrap gap-2">
              {SAMPLE_REQUESTS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => {
                    setRequestText(sample.text);
                    setPasteError('');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white hover:bg-[#e6f4fe] border border-[#bae6fd] text-xs text-[#0c4a6e] transition-all hover:-translate-y-0.5"
                >
                  + {sample.label}
                </button>
              ))}
            </div>
          </div>

          {/* Textarea Card */}
          <div className="rounded-2xl bg-white/90 backdrop-blur border border-[#bae6fd] p-4 sm:p-5 shadow-sm">
            <textarea
              rows={8}
              value={requestText}
              onChange={(e) => {
                setRequestText(e.target.value);
                if (pasteError) setPasteError('');
              }}
              placeholder="e.g. Hey! We need a modern, clean website redesign ASAP with a few pages and maybe a client portal. Keep it affordable..."
              className="w-full resize-y bg-[#f4faff] border border-[#bae6fd] rounded-xl p-4 text-xs sm:text-sm text-[#0c4a6e] placeholder:text-[#0c4a6e]/40 focus:outline-none focus:ring-2 focus:ring-[#0ea5e9] leading-relaxed"
            />

            {/* Empty / Error Message */}
            {pasteError && (
              <div className="mt-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{pasteError}</span>
                </div>
                {simulateError && (
                  <button
                    type="button"
                    onClick={() => {
                      setSimulateError(false);
                      setPasteError('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold hover:bg-rose-700 shrink-0"
                  >
                    Disable Simulation &amp; Retry
                  </button>
                )}
              </div>
            )}

            {/* Loading Progress */}
            {isAnalyzing && (
              <div className="mt-4 p-4 rounded-xl bg-[#e6f4fe] border border-[#bae6fd] space-y-2.5">
                <div className="flex items-center gap-2.5 text-xs font-bold text-[#0284c7]">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>{loadingMessages[loadingStep]}</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-white overflow-hidden">
                  <div
                    className="h-full bg-[#0284c7] transition-all duration-500"
                    style={{ width: `${((loadingStep + 1) / 3) * 100}%` }}
                  />
                </div>
              </div>
            )}

            {/* Action Bar */}
            <div className="mt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <label className="inline-flex items-center gap-2 text-[11px] text-[#0c4a6e]/65 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={simulateError}
                  onChange={(e) => setSimulateError(e.target.checked)}
                  className="rounded border-[#bae6fd] text-[#0284c7] focus:ring-[#0ea5e9]"
                />
                <span>Simulate API error state</span>
              </label>

              <div className="flex items-center gap-2.5">
                {requestText && (
                  <button
                    type="button"
                    onClick={() => {
                      setRequestText('');
                      setPasteError('');
                    }}
                    className="px-4 py-3 rounded-xl bg-[#f4faff] hover:bg-[#e6f4fe] border border-[#bae6fd] text-xs font-bold text-[#0c4a6e]"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  disabled={isAnalyzing}
                  onClick={handleAnalyse}
                  className="flex-1 sm:flex-none px-7 py-3 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold shadow-md shadow-[#0284c7]/20 transition-all hover:-translate-y-0.5 disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{isAnalyzing ? 'Analysing...' : 'Analyse'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Minimalist Studio Visual Banner */}
          <div className="mt-8 rounded-2xl overflow-hidden border border-[#bae6fd] relative h-36 sm:h-44">
            <SafePexelsImage
              src={PEXELS_IMAGES.minimalStudio}
              alt="Clean minimalist workspace"
              className="w-full h-full"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0c4a6e]/80 via-[#0c4a6e]/40 to-transparent flex items-center p-6">
              <div className="max-w-md text-white">
                <p className="text-[10px] uppercase tracking-widest text-[#bae6fd] mb-1">
                  Quote-First Guarantee
                </p>
                <p className="text-xs sm:text-sm font-bold leading-snug">
                  BriefReady never invents requirements. Missing details always default to "To be
                  confirmed".
                </p>
              </div>
            </div>
          </div>
        </main>
      )}

      {activeTab === 'history' && (
        <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 animate-fadeIn">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <span className="text-[11px] uppercase tracking-widest text-[#0284c7]">
                Your saved work
              </span>
              <h1 className="text-2xl sm:text-3xl font-bold mt-1 mb-2">Brief History</h1>
              <p className="text-xs text-[#0c4a6e]/75">
                Reopen saved briefs or remove ones you no longer need.
              </p>
            </div>
            {canViewHistory && (
              <button
                type="button"
                onClick={refreshHistory}
                disabled={historyLoading}
                className="self-start sm:self-auto px-3.5 py-2 rounded-xl bg-white hover:bg-[#e6f4fe] border border-[#bae6fd] text-xs font-bold text-[#0c4a6e] disabled:opacity-60 flex items-center gap-2"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#0284c7] ${historyLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            )}
          </div>

          {!canViewHistory ? (
            <div className="rounded-2xl bg-white/90 border border-[#bae6fd] p-6 sm:p-8 text-center shadow-sm">
              <div className="mx-auto mb-3 w-11 h-11 rounded-xl bg-[#e6f4fe] text-[#0284c7] flex items-center justify-center">
                <FileText className="w-5 h-5" />
              </div>
              <h2 className="text-base font-bold mb-2">Sign in to view saved briefs</h2>
              <p className="text-xs text-[#0c4a6e]/70 mb-5">
                {user?.isGuest
                  ? 'Guest sessions cannot access saved briefs. Sign in with your account to continue.'
                  : 'Saved briefs are available to signed-in users and stay linked to your account.'}
              </p>
              <button
                type="button"
                onClick={handleHistorySignIn}
                className="px-4 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold inline-flex items-center gap-2"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign in
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {historyLoading && (
                <div role="status" className="p-4 rounded-xl bg-[#e6f4fe] border border-[#bae6fd] text-xs text-[#0284c7] flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Loading saved briefs...
                </div>
              )}

              {historyError && (
                <div role="alert" className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span>{historyError}</span>
                  <button
                    type="button"
                    onClick={refreshHistory}
                    disabled={historyLoading}
                    className="self-start sm:self-auto px-3 py-1.5 rounded-lg bg-white border border-rose-200 font-bold disabled:opacity-60"
                  >
                    Try again
                  </button>
                </div>
              )}

              {historyActionError && (
                <div role="alert" className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                  {historyActionError}
                </div>
              )}

              {!historyLoading && !historyError && savedBriefs.length === 0 && (
                <div className="rounded-2xl bg-white/90 border border-[#bae6fd] p-6 sm:p-8 text-center shadow-sm">
                  <div className="mx-auto mb-3 w-11 h-11 rounded-xl bg-[#e6f4fe] text-[#0284c7] flex items-center justify-center">
                    <FileText className="w-5 h-5" />
                  </div>
                  <h2 className="text-base font-bold mb-2">No saved briefs yet</h2>
                  <p className="text-xs text-[#0c4a6e]/70 mb-5">
                    Analyse a request while signed in and it will appear here.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('paste')}
                    className="px-4 py-2.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold"
                  >
                    Start a new brief
                  </button>
                </div>
              )}

              {savedBriefs.length > 0 && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {savedBriefs.map((brief) => {
                    const preview = brief.raw_request || brief.analysis_json?.originalText || '';
                    const updatedAt = brief.updated_at
                      ? new Date(brief.updated_at).toLocaleString()
                      : 'Date unavailable';

                    return (
                      <article
                        key={brief.id}
                        className="rounded-2xl bg-white/95 border border-[#bae6fd] p-5 shadow-sm flex flex-col"
                      >
                        <div className="flex items-start gap-3 mb-3">
                          <div className="w-9 h-9 rounded-xl bg-[#e6f4fe] text-[#0284c7] flex items-center justify-center shrink-0">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <h2 className="font-bold text-sm truncate">
                              {brief.title || 'Untitled brief'}
                            </h2>
                            <p className="mt-1 text-[10px] text-[#0c4a6e]/60 flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              Updated {updatedAt}
                            </p>
                          </div>
                        </div>

                        <p className="text-xs text-[#0c4a6e]/75 leading-relaxed mb-5 line-clamp-3">
                          {preview || 'No original request text was saved.'}
                        </p>

                        <div className="mt-auto flex items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => handleOpenSavedBrief(brief)}
                            className="px-3.5 py-2 rounded-xl bg-[#e6f4fe] hover:bg-[#bae6fd]/70 border border-[#bae6fd] text-xs font-bold text-[#0284c7] inline-flex items-center gap-1.5"
                          >
                            Open brief
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSavedBrief(brief)}
                            disabled={historyLoading || deletingBriefId !== null}
                            aria-label={`Delete ${brief.title || 'saved brief'}`}
                            className="px-3 py-2 rounded-xl bg-white hover:bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700 disabled:opacity-60 inline-flex items-center gap-1.5"
                          >
                            {deletingBriefId === brief.id ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <X className="w-3.5 h-3.5" />
                            )}
                            Delete
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </main>
      )}

      {/* ====================================================================
          VIEW 3: REVIEW SCREEN (SPLIT VIEW + ANSWER CHOICES + APPROVAL BAR)
      ==================================================================== */}
      {activeTab === 'review' && (
        <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 animate-fadeIn">
          {/* Header & Controls */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
            <div>
              <div className="flex items-center gap-2 text-[11px] text-[#0284c7] uppercase tracking-widest mb-1">
                <Clock className="w-3.5 h-3.5" />
                <span>Analysed at {analysis.analyzedAt}</span>
              </div>
              <h1 className="text-2xl font-bold">Review &amp; Clarify Brief</h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setShowChecklist((v) => !v)}
                className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition-all flex items-center gap-1.5 ${
                  showChecklist
                    ? 'bg-[#0284c7] text-white border-[#0284c7]'
                    : 'bg-white text-[#0c4a6e] border-[#bae6fd] hover:bg-[#e6f4fe]'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>Checklist ({analysis.checklist.filter((c) => c.done).length}/{analysis.checklist.length})</span>
              </button>

              <button
                onClick={handleCopySummary}
                className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#e6f4fe] border border-[#bae6fd] text-xs font-bold text-[#0c4a6e] transition-all flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5 text-[#0284c7]" />
                <span>{copiedNotice ? 'Copied!' : 'Copy Brief'}</span>
              </button>

              <button
                onClick={() => setActiveTab('paste')}
                className="px-3.5 py-2 rounded-xl bg-[#e6f4fe] hover:bg-[#bae6fd]/70 border border-[#bae6fd] text-xs font-bold text-[#0284c7] transition-all"
              >
                + New Request
              </button>
            </div>
          </div>

          {/* Pending User-Approval Banner */}
          {pendingChange && (
            <div className="mb-6 p-4 rounded-2xl bg-[#0c4a6e] text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-fadeIn">
              <div className="text-xs space-y-1">
                <p className="text-[#7dd3fc] text-[10px] uppercase tracking-widest font-bold">
                  Approval Required — {pendingChange.source}
                </p>
                <p>
                  Update <strong>{pendingChange.category}</strong> to{' '}
                  <span className="px-2 py-0.5 rounded bg-white/15 font-bold">
                    "{pendingChange.newValue}"
                  </span>{' '}
                  and mark as <strong>Confirmed</strong>?
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => setPendingChange(null)}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleApproveChange}
                  className="px-4 py-2 rounded-xl bg-[#0ea5e9] hover:bg-[#38bdf8] text-[#0c4a6e] text-xs font-bold transition-colors flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  Approve change
                </button>
              </div>
            </div>
          )}

          {/* Contradiction Alerts */}
          {analysis.contradictions.length > 0 && (
            <div className="mb-6 space-y-3">
              {analysis.contradictions.map((c) => (
                <div
                  key={c.id}
                  className="p-4 rounded-2xl bg-amber-50/90 border border-amber-300 text-amber-950 flex items-start gap-3"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="text-xs leading-relaxed">
                    <p className="font-bold">Contradiction Alert: {c.title}</p>
                    <p className="text-amber-900/80 mt-0.5">{c.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Split View: Left = Original Message | Right = Structured Brief */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT COLUMN: Original Message + Vague Word Highlights */}
            <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-24">
              <div className="rounded-2xl bg-white/90 backdrop-blur border border-[#bae6fd] p-5 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <FileText className="w-4 h-4 text-[#0284c7]" />
                    <span>Original Client Message</span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                    {analysis.vagueMatches.length} vague terms
                  </span>
                </div>

                <div className="p-4 rounded-xl bg-[#f4faff] border border-[#bae6fd] text-xs sm:text-sm leading-loose text-[#0c4a6e]">
                  {renderedOriginalMessage}
                </div>

                <p className="mt-3 text-[11px] text-[#0c4a6e]/65">
                  Tip: Tap or hover any highlighted amber word to focus its related brief point on
                  the right.
                </p>
              </div>

              {/* Approval Audit Log */}
              {approvalLog.length > 0 && (
                <div className="rounded-2xl bg-white/85 border border-[#bae6fd] p-4">
                  <p className="text-[11px] uppercase tracking-wider text-[#0284c7] font-bold mb-2">
                    Approved Changes Log
                  </p>
                  <ul className="space-y-1.5 text-xs">
                    {approvalLog.map((entry) => (
                      <li
                        key={entry.id}
                        className="flex items-center justify-between gap-2 text-[#0c4a6e]/80"
                      >
                        <span className="truncate">✓ {entry.text}</span>
                        <span className="text-[10px] text-[#0c4a6e]/50 shrink-0">{entry.time}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* RIGHT COLUMN: Structured Brief + Checklist + Answer Choices */}
            <div className="lg:col-span-7 space-y-6">
              {/* Optional Editable Checklist Drawer */}
              {showChecklist && (
                <div className="rounded-2xl bg-white/95 border border-[#bae6fd] p-5 shadow-sm animate-fadeIn">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-sm font-bold flex items-center gap-2">
                      <Layers className="w-4 h-4 text-[#0284c7]" />
                      Kickoff Action Checklist
                    </h2>
                    <button
                      onClick={() => setShowChecklist(false)}
                      className="text-xs text-[#0c4a6e]/60 hover:text-[#0c4a6e]"
                    >
                      Hide
                    </button>
                  </div>
                  <div className="space-y-2">
                    {analysis.checklist.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => toggleChecklistItem(item.id)}
                        className="w-full text-left p-2.5 rounded-xl bg-[#f4faff] hover:bg-[#e6f4fe] border border-[#bae6fd]/70 flex items-center gap-3 text-xs transition-colors"
                      >
                        {item.done ? (
                          <CheckSquare className="w-4 h-4 text-teal-600 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-[#0c4a6e]/40 shrink-0" />
                        )}
                        <span className={item.done ? 'line-through text-[#0c4a6e]/50' : ''}>
                          {item.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Filter Tabs */}
              <div className="flex flex-wrap gap-2">
                {['All', 'Confirmed', 'Unclear', 'Missing'].map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setStatusFilter(tab)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                      statusFilter === tab
                        ? 'bg-[#0284c7] text-white border-[#0284c7] shadow-sm'
                        : 'bg-white text-[#0c4a6e] border-[#bae6fd] hover:bg-[#e6f4fe]'
                    }`}
                  >
                    {tab} ({statusCounts[tab]})
                  </button>
                ))}
              </div>

              {/* Brief Point Cards */}
              <div className="space-y-4">
                {filteredItems.map((item) => {
                  const isHighlighted =
                    highlightedTerm && item.linkedTerms.includes(highlightedTerm);

                  const badgeStyle =
                    item.status === 'Confirmed'
                      ? 'bg-teal-50 text-teal-800 border-teal-200'
                      : item.status === 'Unclear'
                      ? 'bg-amber-50 text-amber-900 border-amber-200'
                      : 'bg-slate-100 text-slate-700 border-slate-200';

                  const StatusIcon =
                    item.status === 'Confirmed'
                      ? CheckCircle2
                      : item.status === 'Unclear'
                      ? HelpCircle
                      : CircleDashed;

                  return (
                    <div
                      key={item.id}
                      className={`rounded-2xl bg-white/90 backdrop-blur border p-5 transition-all ${
                        isHighlighted
                          ? 'border-[#0284c7] ring-2 ring-[#0ea5e9]/40 shadow-md'
                          : 'border-[#bae6fd] shadow-sm'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3 mb-2">
                        <div>
                          <span className="text-[10px] uppercase tracking-widest text-[#0284c7]">
                            {item.category}
                          </span>
                          {editingItemId === item.id ? (
                            <div className="mt-2 flex flex-col sm:flex-row gap-2">
                              <input
                                type="text"
                                value={editDraft}
                                onChange={(e) => setEditDraft(e.target.value)}
                                className="flex-1 px-3 py-1.5 rounded-lg bg-[#f4faff] border border-[#0ea5e9] text-xs focus:outline-none"
                              />
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleStageInlineEdit(item)}
                                  className="px-3 py-1.5 rounded-lg bg-[#0284c7] text-white text-xs font-bold"
                                >
                                  Stage Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingItemId(null)}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#f4faff] border border-[#bae6fd] text-xs"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <h3 className="text-sm font-bold mt-0.5">{item.value}</h3>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${badgeStyle}`}
                          >
                            <StatusIcon className="w-3.5 h-3.5" />
                            {item.status}
                          </span>
                          <button
                            type="button"
                            aria-label={`Edit ${item.category}`}
                            onClick={() => {
                              setEditingItemId(item.id);
                              setEditDraft(item.value === 'To be confirmed' ? '' : item.value);
                            }}
                            className="p-1.5 rounded-lg text-[#0c4a6e]/50 hover:text-[#0284c7] hover:bg-[#e6f4fe] transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <p className="text-xs text-[#0c4a6e]/75 mb-3">{item.summary}</p>

                      {item.quote ? (
                        <blockquote className="p-3 rounded-xl bg-[#f4faff] border-l-2 border-[#0284c7] text-[11px] text-[#0c4a6e]/85 italic">
                          "{item.quote}"
                        </blockquote>
                      ) : (
                        <div className="p-2.5 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-[11px] text-slate-600">
                          No matching quote found — status locked to <strong>To be confirmed</strong>.
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Client Questions & Quick Answer Choices */}
              <div className="rounded-2xl bg-white/95 border border-[#bae6fd] p-5 sm:p-6 shadow-sm">
                <div className="flex items-center gap-2 mb-1">
                  <MessageSquare className="w-4 h-4 text-[#0284c7]" />
                  <h2 className="text-base font-bold">Client Questions &amp; Quick Answer Choices</h2>
                </div>
                <p className="text-xs text-[#0c4a6e]/70 mb-5">
                  Tap a quick option below to stage a brief update. Every change requires your
                  explicit approval.
                </p>

                <div className="space-y-5">
                  {analysis.questions.map((q) => (
                    <div
                      key={q.id}
                      className="p-4 rounded-xl bg-[#f4faff] border border-[#bae6fd]/80"
                    >
                      <p className="text-[10px] uppercase tracking-widest text-[#0284c7] mb-1">
                        {q.category}
                      </p>
                      <p className="text-xs font-bold mb-3">{q.question}</p>
                      <div className="flex flex-wrap gap-2">
                        {q.choices.map((choice) => {
                          const isStaged =
                            pendingChange &&
                            pendingChange.targetItemId === q.targetItemId &&
                            pendingChange.newValue === choice;

                          return (
                            <button
                              key={choice}
                              type="button"
                              onClick={() => handleSelectQuickAnswer(q, choice)}
                              className={`px-3 py-2 rounded-xl text-xs border transition-all ${
                                isStaged
                                  ? 'bg-[#0284c7] text-white border-[#0284c7] font-bold shadow-sm'
                                  : 'bg-white hover:bg-[#e6f4fe] text-[#0c4a6e] border-[#bae6fd]'
                              }`}
                            >
                              {choice}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </main>
      )}

      {/* ====================================================================
          FOOTER
      ==================================================================== */}
      <footer className="mt-16 border-t border-[#bae6fd] bg-white/70">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] text-[#0c4a6e]/65">
          <p>
            <strong>BriefReady</strong> — Minimalist Client Brief Engine (React + Tailwind + Three.js)
          </p>
          <p>Frontend anon-key-only architecture • Zero secret keys exposed</p>
        </div>
      </footer>

      {/* Auth Modal */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        user={user}
        onAuthSuccess={handleAuthSuccess}
        onSignOut={handleSignOut}
      />
    </div>
  );
}