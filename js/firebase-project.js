// Shared Firebase project id — one source of truth for the renderer
// (classic <script> global) and the main process (require).
// Loads BEFORE js/firebase-init.js, which reads
// StoreFirebaseProject.projectId instead of a literal.
var StoreFirebaseProject = { projectId: 'store-3384c' };
if (typeof module !== 'undefined' && module.exports) module.exports = StoreFirebaseProject;
if (typeof window !== 'undefined') window.StoreFirebaseProject = StoreFirebaseProject;
