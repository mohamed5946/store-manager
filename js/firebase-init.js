window.STORE_FIREBASE_CONFIG={
  apiKey:'AIzaSyA-66Gg5n92-wqyVJcjatmUJUYnQG_b7Qg',
  authDomain:'store-3384c.firebaseapp.com',
  projectId:StoreFirebaseProject.projectId,
  storageBucket:'store-3384c.firebasestorage.app',
  messagingSenderId:'766975771796',
  appId:'1:766975771796:web:7e746d8f9c236513e8e081'
};
// The store connection (null when the SDK did not load — the ERP keeps
// working offline; the store sections just stay disconnected).
window.StoreFB=(window.StoreFBFactory&&window.firebase)
  ? window.StoreFBFactory.create(window.firebase,window.STORE_FIREBASE_CONFIG)
  : null;
