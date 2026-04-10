import { db, auth } from "./firebaseconnect.js";
import { collection, getDocs, doc, updateDoc, query, where, onSnapshot } from "https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.3.0/firebase-auth.js";

const coursesContainer = document.getElementById('courses-container');
const courseModal = document.getElementById('course-modal');
const modalClose = document.getElementById('modal-close');
const courseTitle = document.getElementById('course-title');
const courseDesc = document.getElementById('course-desc');
const courseCat = document.getElementById('course-cat');
const courseMode = document.getElementById('course-mode');
const courseFee = document.getElementById('course-fee');
const courseDiscount = document.getElementById('course-discount');
const courseDuration = document.getElementById('course-duration');
const coursePre = document.getElementById('course-pre');
const enrollBtn = document.getElementById('enroll-btn');
let currentCourseId = null;
let currentStudentUid = null;

// --- Modal handling ---
modalClose.onclick = () => courseModal.style.display = 'none';
window.onclick = (e) => { if (e.target === courseModal) courseModal.style.display = 'none'; };

// --- Load Courses ---
async function loadCourses() {
  onSnapshot(collection(db, 'courses'), snapshot => {
    coursesContainer.innerHTML = '';
    snapshot.forEach(docSnap => {
      const c = docSnap.data();
      if (!c.archived) {
        const card = document.createElement('div');
        card.className = 'course-card';
        card.innerHTML = `
          <h3>${c.title}</h3>
          <p>${c.category || ''}</p>
          <p><strong>Mode:</strong> ${c.mode}</p>
          <p><strong>Fee:</strong> $${c.fee}</p>
          <button class="details-btn">View Details</button>
        `;
        coursesContainer.appendChild(card);

        card.querySelector('.details-btn').onclick = () => showCourseModal(docSnap.id, c);
      }
    });
  });
}

// --- Show Course Modal ---
function showCourseModal(id, c) {
  currentCourseId = id;
  courseTitle.textContent = c.title;
  courseDesc.textContent = c.description || '';
  courseCat.textContent = c.category || '';
  courseMode.textContent = c.mode;
  courseFee.textContent = c.fee;
  courseDiscount.textContent = c.discount || 0;
  courseDuration.textContent = c.duration || 0;
  coursePre.textContent = c.prerequisites || '';
  courseModal.style.display = 'flex';
}

// --- Enroll ---
enrollBtn.onclick = async () => {
  if (!currentStudentUid) return alert("Not logged in!");
  try {
    const userRef = doc(db, 'users', currentStudentUid);
    const userSnap = await getDocs(query(collection(db, 'users'), where('uid', '==', currentStudentUid)));
    const userData = userSnap.docs[0].data();
    let courses = userData.enrolledCourses || [];
    if (!courses.includes(currentCourseId)) {
      courses.push(currentCourseId);
      await updateDoc(userRef, { enrolledCourses: courses });
      alert("Enrolled Successfully!");
      courseModal.style.display = 'none';
    } else {
      alert("Already enrolled in this course!");
    }
  } catch (e) {
    alert("Error: " + e.message);
  }
};

// --- Auth State ---
onAuthStateChanged(auth, user => {
  const studentInfo = document.getElementById('student-info');
  if (user) {
    studentInfo.textContent = `Welcome, ${user.displayName || user.email}`;
    currentStudentUid = user.uid;
    loadCourses();
  } else {
    window.location.href = '/login.html';
  }
});

// --- Logout ---
document.getElementById('logout-btn').onclick = async () => {
  await signOut(auth);
  window.location.href = '/login.html';
};
