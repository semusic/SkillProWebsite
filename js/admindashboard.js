// admindashboard.js
import { db, auth, storage } from "../js/firebaseconnect.js";
import {
  collection, addDoc, updateDoc, deleteDoc, doc,
  onSnapshot, getDocs, serverTimestamp, writeBatch, getDoc, setDoc
} from "https://www.gstatic.com/firebasejs/12.3.0/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.3.0/firebase-auth.js";
import { ref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/12.3.0/firebase-storage.js";

const $ = id => document.getElementById(id);
const storageRef = path => ref(storage, path);

/* ---------- Modal Utilities ---------- */
function openModal(title, html, onSubmit){
  $("modal-title").textContent = title;
  $("modal-form").innerHTML = html;
  $("modal").style.display = "flex";
  $("modal-form").onsubmit = async e => { e.preventDefault(); await onSubmit(); };
  $("modal-close").onclick = closeModal;
  if(!window.modalClickListenerAttached){
    window.addEventListener("click", e => { if(e.target === $("modal")) closeModal(); });
    window.modalClickListenerAttached = true;
  }
}
function closeModal(){ $("modal").style.display="none"; $("modal-form").innerHTML=""; }

/* ---------- Navigation ---------- */
const sections = document.querySelectorAll(".section");
document.querySelectorAll(".sidebar nav li a").forEach(link => {
  link.addEventListener("click", e => {
    e.preventDefault();
    sections.forEach(s=>s.classList.remove("active"));
    document.querySelectorAll(".sidebar nav li").forEach(li=>li.classList.remove("active"));
    const sec = "section-" + link.id.replace("nav-","");
    $(sec).classList.add("active");
    link.parentElement.classList.add("active");
    $("section-title").textContent = link.textContent;
  });
});

/* ---------- Auth ---------- */
onAuthStateChanged(auth, async user => {
  if(!user){
    window.location.href = '../login.html';
    return;
  }
  try{
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);
    const role = snap.exists() ? (snap.data().role||'student') : 'student';
    if(role !== 'admin'){
      alert('Access denied. Admins only.');
      window.location.href = '../index.html';
      return;
    }
    $("admin-user").textContent = `Logged in: ${user.displayName||user.email}`;
  } catch(e){
    console.error(e);
    window.location.href = '../login.html';
  }
});

/* ---------- Caches ---------- */
let CACHE = { courses: [], batches: [], students: [], instructors: [], payments: [], inquiries: [], categories: [], modules: [] };

async function refreshCaches(){
  const [cs, bs, ss, ins, pays, inq, cats, mods] = await Promise.all([
    getDocs(collection(db,"courses")),
    getDocs(collection(db,"batches")),
    getDocs(collection(db,"students")),
    getDocs(collection(db,"instructors")),
    getDocs(collection(db,"payments")),
    getDocs(collection(db,"inquiries")),
    getDocs(collection(db,"categories")),
    getDocs(collection(db,"modules"))
  ]);
  CACHE.courses = cs.docs.map(d=>({id:d.id,...d.data()}));
  CACHE.batches = bs.docs.map(d=>({id:d.id,...d.data()}));
  CACHE.students = ss.docs.map(d=>({id:d.id,...d.data()}));
  CACHE.instructors = ins.docs.map(d=>({id:d.id,...d.data()}));
  CACHE.payments = pays.docs.map(d=>({id:d.id,...d.data()}));
  CACHE.inquiries = inq.docs.map(d=>({id:d.id,...d.data()}));
  CACHE.categories = cats.docs.map(d=>({id:d.id,...d.data()}));
  CACHE.modules = mods.docs.map(d=>({id:d.id,...d.data()}));

  $("report-students").textContent = CACHE.students.length;
  $("report-batches").textContent = CACHE.batches.length;
  $("report-inquiries").textContent = CACHE.inquiries.length;
  $("report-revenue").textContent = CACHE.payments.reduce((s,p)=>s+(p.amount||0),0);
}

/* ---------- Enrollment Review ---------- */
const reviewTable = $("review-table");
function loadApplications(){
  onSnapshot(collection(db,"applications"), snap=>{
    reviewTable.innerHTML="";
    snap.forEach(docSnap=>{
      const v = docSnap.data();
      const tr = document.createElement("tr");
      const filesHTML = (v.files||[]).map(f=>`<a href="${f.url}" target="_blank">${f.name}</a>`).join("<br>");
      tr.innerHTML=`
        <td>${v.name||""}</td>
        <td>${v.email||""}</td>
        <td>${(CACHE.courses.find(c=>c.id===v.courseId)||{}).title||v.courseTitle||""}</td>
        <td>${v.prereqNotes||""}</td>
        <td>${filesHTML}</td>
        <td>
          <button class="action-btn" data-id="${docSnap.id}" data-action="approve">Approve</button>
          <button class="btn" data-id="${docSnap.id}" data-action="reject">Reject</button>
        </td>`;
      reviewTable.appendChild(tr);

      tr.querySelector('[data-action="approve"]').onclick = async ()=>{
        // Create/Update student record
        const studentDoc = await addDoc(collection(db,"students"), {
          name:v.name,email:v.email, uid: v.uid||'',
          courseId:v.courseId,
          courseName:(CACHE.courses.find(c=>c.id===v.courseId)||{}).title||v.courseTitle||"",
          batchId:v.batchId||"", batchName:v.batchName||"",
          status:"Enrolled", createdAt:serverTimestamp()
        });

        // Grant portal access and attach course to user's profile
        if (v.uid) {
          const userRef = doc(db, 'users', v.uid);
          const uSnap = await getDoc(userRef);
          const current = uSnap.exists() ? uSnap.data() : {};
          const courses = Array.isArray(current.enrolledCourses) ? [...current.enrolledCourses] : [];
          if (!courses.includes(v.courseId)) courses.push(v.courseId);
          await setDoc(userRef, { role: 'student', portalAccess: 'full', enrolledCourses: courses }, { merge: true });
        }

        await updateDoc(doc(db,"applications",docSnap.id), {status:"approved",processedAt:serverTimestamp(), studentId:studentDoc.id});
        await refreshCaches(); alert("Application approved. Student portal access granted.");
      };

      tr.querySelector('[data-action="reject"]').onclick = async ()=>{
        const reason = prompt("Reason for rejection (optional):");
        await updateDoc(doc(db,"applications",docSnap.id), {status:"rejected", rejectedReason:reason, processedAt:serverTimestamp()});
        alert("Application rejected.");
      };
    });
  });
}
$("refresh-review")?.addEventListener("click", loadApplications);

/* ---------- Students CRUD ---------- */
const studentTable = $("student-table");
function loadStudents(){
  onSnapshot(collection(db,"students"), snap=>{
    studentTable.innerHTML="";
    snap.forEach(d=>{
      const v=d.data();
      const tr=document.createElement("tr");
      tr.innerHTML=`
        <td>${v.name||""}</td>
        <td>${v.email||""}</td>
        <td>${v.status||"Applicant"}</td>
        <td>${v.courseName||""}</td>
        <td>${v.batchName||""}</td>
        <td>${v.balance!=null?v.balance:0}</td>
        <td>
          <button class="action-btn" data-id="${d.id}" data-action="edit">Edit</button>
          <button class="delete action-btn" data-id="${d.id}" data-action="delete">Delete</button>
        </td>`;
      studentTable.appendChild(tr);
      tr.querySelector('[data-action="edit"]').onclick = ()=> openEditStudent(d.id,v);
      tr.querySelector('[data-action="delete"]').onclick = async ()=>{
        if(confirm("Delete student?")) await deleteDoc(doc(db,"students",d.id));
      };
    });
  });
}

async function openEditStudent(id,data){
  await refreshCaches();
  openModal("Edit Student",`
    <label>Name</label><input id="es-name" value="${data.name||''}">
    <label>Email</label><input id="es-email" value="${data.email||''}">
    <label>Course</label><select id="es-course">${CACHE.courses.map(c=>`<option value="${c.id}" ${c.id===data.courseId?'selected':''}>${c.title}</option>`).join("")}</select>
    <label>Batch</label><select id="es-batch">${CACHE.batches.map(b=>`<option value="${b.id}" ${b.id===data.batchId?'selected':''}>${b.name}</option>`).join("")}</select>
    <label>Status</label><input id="es-status" value="${data.status||''}">
    <button class="btn-primary full">Update</button>
  `, async ()=>{
    await updateDoc(doc(db,"students",id), {
      name:$("es-name").value, email:$("es-email").value,
      courseId:$("es-course").value,
      courseName:(CACHE.courses.find(c=>c.id===$("es-course").value)||{}).title||"",
      batchId:$("es-batch").value,
      batchName:(CACHE.batches.find(b=>b.id===$("es-batch").value)||{}).name||"",
      status:$("es-status").value
    });
    closeModal(); await refreshCaches();
  });
}

/* ---------- Courses CRUD ---------- */
const courseTable = $("course-table");
function loadCourses(){
  onSnapshot(collection(db,"courses"), snap=>{
    courseTable.innerHTML="";
    snap.forEach(d=>{
      const v=d.data();
      const tr=document.createElement("tr");
      tr.innerHTML=`
        <td>${v.title||""}</td>
        <td>${v.duration||""}</td>
        <td>${v.capacity||""}</td>
        <td>${v.prerequisites||""}</td>
        <td>${v.category||""}</td>
        <td>${(v.modules||[]).join(", ")}</td>
        <td>
          <button class="action-btn" data-id="${d.id}" data-action="edit">Edit</button>
          <button class="delete action-btn" data-id="${d.id}" data-action="delete">Delete</button>
        </td>`;
      courseTable.appendChild(tr);
      tr.querySelector('[data-action="edit"]').onclick = ()=> openEditCourse(d.id,v);
      tr.querySelector('[data-action="delete"]').onclick = async ()=>{if(confirm("Delete course?")) await deleteDoc(doc(db,"courses",d.id))};
    });
  });
}

// ADD COURSE BUTTON: Now works!
$("add-course-btn").onclick = async () => {
  await refreshCaches();
  openModal("Add Course", `
    <label>Title</label><input id="ac-title" required>
    <label>Description</label><textarea id="ac-desc"></textarea>
    <label>Duration</label><input id="ac-duration" type="number" required>
    <label>Category</label>
      <select id="ac-cat">${CACHE.categories.map(c=>`<option value="${c.name}">${c.name}</option>`).join("")}</select>
    <label>Capacity</label><input id="ac-cap" type="number" required>
    <label>Prerequisites</label><input id="ac-pre">
    <label>Modules (comma-separated)</label><input id="ac-modules">
    <label>Course Image</label><input type="file" id="ac-image" accept="image/*">
    <button class="btn-primary full">Add Course</button>
  `, async ()=>{
    const modules = $("ac-modules").value
      .split(",").map(m=>m.trim()).filter(Boolean);

    // Handle image upload
    let imageUrl = "";
    const fileInput = $("ac-image");
    if(fileInput.files.length > 0){
      const file = fileInput.files[0];
      const imgRef = storageRef(`courses/${Date.now()}_${file.name}`);
      await uploadBytes(imgRef, file);
      imageUrl = await getDownloadURL(imgRef);
    }

    const newCourse = {
      title: $("ac-title").value,
      description: $("ac-desc").value,
      duration: parseInt($("ac-duration").value)||0,
      category: $("ac-cat").value,
      capacity: parseInt($("ac-cap").value)||0,
      prerequisites: $("ac-pre").value,
      modules,
      imageUrl  // store image URL in Firestore
    };

    const courseRef = await addDoc(collection(db,"courses"), newCourse);

    // Add modules
    for(let i=0;i<modules.length;i++){
      await addDoc(collection(db,"modules"), { courseId: courseRef.id, name: modules[i], order: i });
    }

    closeModal(); await refreshCaches();
  });
};


async function openEditCourse(id, data){
  await refreshCaches();
  openModal("Edit Course", `
    <label>Title</label><input id="ec-title" value="${data.title||''}">
    <label>Description</label><textarea id="ec-desc">${data.description||''}</textarea>
    <label>Duration</label><input id="ec-duration" type="number" value="${data.duration||0}">
    <label>Category</label>
      <select id="ec-cat">
        ${CACHE.categories.map(c=>`<option value="${c.name}" ${c.name===data.category?'selected':''}>${c.name}</option>`).join("")}
      </select>
    <label>Capacity</label><input id="ec-cap" type="number" value="${data.capacity||0}">
    <label>Prerequisites</label><input id="ec-pre" value="${data.prerequisites||''}">
    <label>Modules (comma-separated)</label><input id="ec-modules" value="${(data.modules||[]).join(', ')}">
    <label>Course Image</label><input type="file" id="ec-image" accept="image/*">
    <button class="btn-primary full">Update</button>
  `, async ()=>{
    const modules = $("ec-modules").value.split(",").map(m=>m.trim()).filter(Boolean);

    let imageUrl = data.imageUrl || "";
    const fileInput = $("ec-image");
    if(fileInput.files.length > 0){
      const file = fileInput.files[0];
      const imgRef = storageRef(`courses/${Date.now()}_${file.name}`);
      await uploadBytes(imgRef, file);
      imageUrl = await getDownloadURL(imgRef);
    }

    const batch = writeBatch(db);
    const courseRef = doc(db,"courses", id);
    batch.update(courseRef, {
      title: $("ec-title").value,
      description: $("ec-desc").value,
      duration: parseInt($("ec-duration").value)||0,
      category: $("ec-cat").value,
      capacity: parseInt($("ec-cap").value) || 0,
      prerequisites: $("ec-pre").value,
      modules,
      imageUrl
    });

    modules.forEach((m,i) => {
      const modRef = doc(collection(db,"modules"));
      batch.set(modRef, { courseId: id, name: m, order: i });
    });

    await batch.commit();
    closeModal(); await refreshCaches();
  });
}


/* ---------- Modules Table Rendering ---------- */
const moduleTable = $("module-table");
function loadModules(){
  onSnapshot(collection(db,"modules"), snap=>{
    moduleTable.innerHTML="";
    snap.forEach(d=>{
      const v=d.data();
      const course = CACHE.courses.find(c=>c.id===v.courseId);
      const tr=document.createElement("tr");
      tr.innerHTML=`
        <td>${v.name||""}</td>
        <td>${course?.title||""}</td>
        <td>${v.order||0}</td>
        <td>
          <button class="delete action-btn" data-id="${d.id}" data-action="delete">Delete</button>
        </td>`;
      moduleTable.appendChild(tr);
      tr.querySelector('[data-action="delete"]').onclick = async ()=>{
        if(confirm("Delete module?")) await deleteDoc(doc(db,"modules",d.id));
      };
    });
  });
}

/* ---------- Batches CRUD & Calendar ---------- */
const batchTable = $("batch-table");
let calendar; // global calendar reference

function renderCalendar() {
  const calendarEl = $("calendar");
  if (!calendarEl) return;
  if (window.calendar) window.calendar.destroy();

  window.calendar = new FullCalendar.Calendar(calendarEl, {
    initialView: 'dayGridMonth',
    headerToolbar: { left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek' },
    events: CACHE.batches.map(b => {
      const instructors = CACHE.instructors.filter(i => (i.assignedBatchIds || []).includes(b.id));
      const instructorNames = instructors.map(i => i.name).join(", ") || "Unassigned";

      return {
        id: b.id,
        title: `${b.name} (${instructorNames})`,
        start: b.startDate?.toDate?.() || new Date(),
        end: b.endDate?.toDate?.() || new Date(),
        extendedProps: {
          location: b.location || "",
          capacity: b.capacity || 0,
          instructors,
          batch: b
        }
      };
    }),
    eventDidMount: info => {
      info.el.title = `Location: ${info.event.extendedProps.location}\nCapacity: ${info.event.extendedProps.capacity}`;
    },
    eventClick: info => {
      const batch = info.event.extendedProps.batch;
      const students = CACHE.students.filter(s => s.batchId === batch.id);
      const instructorNames = info.event.extendedProps.instructors.map(i => i.name).join(", ") || "Unassigned";

      openModal(`Batch: ${batch.name}`, `
        <p><strong>Course:</strong> ${(CACHE.courses.find(c=>c.id===batch.courseId)||{}).title || batch.courseName}</p>
        <p><strong>Instructors:</strong> ${instructorNames}</p>
        <p><strong>Location:</strong> ${batch.location || "N/A"}</p>
        <p><strong>Capacity:</strong> ${batch.capacity || 0}</p>
        <h4>Enrolled Students (${students.length})</h4>
        <ul>
          ${students.map(s => `<li>${s.name} (${s.email}) - ${s.status || "Applicant"}</li>`).join("")}
        </ul>
      `, ()=>{}); // No submit button needed
    }
  });

  window.calendar.render();
}

function loadBatches() {
  onSnapshot(collection(db,"batches"), snap => {
    batchTable.innerHTML = "";
    snap.forEach(d => {
      const v = d.data();
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${v.name||""}</td>
        <td>${(CACHE.courses.find(c=>c.id===v.courseId)||{}).title||v.courseName||""}</td>
        <td>${v.startDate?.toDate?.().toLocaleDateString()||""}</td>
        <td>${v.endDate?.toDate?.().toLocaleDateString()||""}</td>
        <td>${v.location||""}</td>
        <td>${v.capacity||""}</td>
        <td>
          <button class="action-btn" data-id="${d.id}" data-action="edit">Edit</button>
          <button class="delete action-btn" data-id="${d.id}" data-action="delete">Delete</button>
        </td>`;
      batchTable.appendChild(tr);

      tr.querySelector('[data-action="edit"]').onclick = () => openEditBatch(d.id, v);
      tr.querySelector('[data-action="delete"]').onclick = async () => {
        if(confirm("Delete batch?")) await deleteDoc(doc(db,"batches",d.id));
      };
    });
    renderCalendar();
  });
}

$("add-batch-btn").onclick = async () => {
  await refreshCaches();
  openModal("Add Batch", `
    <label>Batch Name</label><input id="b-name" required>
    <label>Course</label><select id="b-course">${CACHE.courses.map(c=>`<option value="${c.id}">${c.title}</option>`).join("")}</select>
    <label>Start Date</label><input type="date" id="b-start" required>
    <label>End Date</label><input type="date" id="b-end" required>
    <label>Location</label><input id="b-location">
    <label>Capacity</label><input type="number" id="b-cap">
    <button class="btn-primary full">Save</button>
  `, async () => {
    const name = $("b-name").value.trim();
    const courseId = $("b-course").value;
    const courseName = (CACHE.courses.find(c=>c.id===courseId)||{}).title||"";
    const startDate = new Date($("b-start").value);
    const endDate = new Date($("b-end").value);
    const location = $("b-location").value.trim();
    const capacity = parseInt($("b-cap").value)||0;

    await addDoc(collection(db,"batches"), { name, courseId, courseName, startDate, endDate, location, capacity, createdAt: serverTimestamp() });
    closeModal(); await refreshCaches();
  });
};

async function openEditBatch(id, data) {
  await refreshCaches();
  openModal("Edit Batch", `
    <label>Batch Name</label><input id="eb-name" value="${data.name||''}" required>
    <label>Course</label><select id="eb-course">${CACHE.courses.map(c=>`<option value="${c.id}" ${c.id===data.courseId?'selected':''}>${c.title}</option>`).join("")}</select>
    <label>Start Date</label><input type="date" id="eb-start" value="${data.startDate?.toDate?.().toISOString().slice(0,10)||''}">
    <label>End Date</label><input type="date" id="eb-end" value="${data.endDate?.toDate?.().toISOString().slice(0,10)||''}">
    <label>Location</label><input id="eb-location" value="${data.location||''}">
    <label>Capacity</label><input type="number" id="eb-cap" value="${data.capacity||0}">
    <button class="btn-primary full">Update</button>
  `, async () => {
    const name = $("eb-name").value.trim();
    const courseId = $("eb-course").value;
    const courseName = (CACHE.courses.find(c=>c.id===courseId)||{}).title||"";
    const startDate = new Date($("eb-start").value);
    const endDate = new Date($("eb-end").value);
    const location = $("eb-location").value.trim();
    const capacity = parseInt($("eb-cap").value)||0;

    await updateDoc(doc(db,"batches",id), { name, courseId, courseName, startDate, endDate, location, capacity });
    closeModal(); await refreshCaches();
  });
}

/* ---------- Instructors CRUD ---------- */
const instructorTable = $("instructor-table");
function loadInstructors(){
  onSnapshot(collection(db,"instructors"), snap=>{
    instructorTable.innerHTML="";
    snap.forEach(d=>{
      const v=d.data();
      const tr=document.createElement("tr");
      tr.innerHTML=`
        <td>${v.name||""}</td>
        <td>${v.email||""}</td>
        <td>${v.phone||""}</td>
        <td>${v.course||""}</td>
        <td>
          <button class="action-btn" data-id="${d.id}" data-action="edit">Edit</button>
          <button class="delete action-btn" data-id="${d.id}" data-action="delete">Delete</button>
        </td>`;
      instructorTable.appendChild(tr);
      tr.querySelector('[data-action="edit"]').onclick = ()=> openEditInstructor(d.id,v);
      tr.querySelector('[data-action="delete"]').onclick = async ()=>{if(confirm("Delete instructor?")) await deleteDoc(doc(db,"instructors",d.id))};
    });
  });
}

async function openEditInstructor(id, data){
  await refreshCaches(); // ensures CACHE.batches is up-to-date
  const batchOptions = CACHE.batches.map(b=>{
    const selected = data.assignedBatchIds?.includes(b.id) ? 'selected' : '';
    return `<option value="${b.id}" ${selected}>${b.name}</option>`;
  }).join("");

  openModal("Edit Instructor", `
    <label>Name</label><input id="ei-name" value="${data.name||''}">
    <label>Email</label><input id="ei-email" type="email" value="${data.email||''}">
    <label>Phone</label><input id="ei-phone" value="${data.phone||''}">
    <label>Assigned Batches</label>
    <select id="ei-batches" multiple style="height:120px;">
      ${batchOptions}
    </select>
    <button class="btn-primary full">Update</button>
  `, async ()=>{
    const assignedBatchIds = Array.from($("ei-batches").selectedOptions).map(o=>o.value);
    await updateDoc(doc(db,"instructors",id),{
      name:$("ei-name").value,
      email:$("ei-email").value,
      phone:$("ei-phone").value,
      assignedBatchIds
    });
    closeModal(); await refreshCaches();
  });
}

/* ---------- Payments CRUD ---------- */
const paymentTable = $("payment-table");
function loadPayments(){
  onSnapshot(collection(db,"payments"), snap=>{
    paymentTable.innerHTML="";
    snap.forEach(d=>{
      const v=d.data();
      const tr=document.createElement("tr");
      tr.innerHTML=`
        <td>${(CACHE.students.find(s=>s.id===v.studentId)||{}).name||v.studentName||""}</td>
        <td>${v.amount||0}</td>
        <td>${v.method||""}</td>
        <td>${v.date?.toDate?.()?.toLocaleDateString()||""}</td>
        <td>
          <button class="action-btn" data-id="${d.id}" data-action="edit">Edit</button>
          <button class="delete action-btn" data-id="${d.id}" data-action="delete">Delete</button>
        </td>`;
      paymentTable.appendChild(tr);
      tr.querySelector('[data-action="edit"]').onclick = ()=> openEditPayment(d.id,v);
      tr.querySelector('[data-action="delete"]').onclick = async ()=>{if(confirm("Delete payment?")) await deleteDoc(doc(db,"payments",d.id))};
    });
  });
}

async function openEditPayment(id,data){
  openModal("Edit Payment",`
    <label>Amount</label><input id="ep-amount" type="number" value="${data.amount||0}">
    <label>Method</label><input id="ep-method" value="${data.method||''}">
    <button class="btn-primary full">Update</button>
  `, async ()=>{
    await updateDoc(doc(db,"payments",id),{
      amount:parseFloat($("ep-amount").value)||0,
      method:$("ep-method").value
    });
    closeModal(); await refreshCaches();
  });
}

/* ---------- Inquiries CRUD ---------- */
const inquiryTable = $("inquiry-table");
function loadInquiries(){
  onSnapshot(collection(db,"inquiries"), snap=>{
    inquiryTable.innerHTML="";
    snap.forEach(d=>{
      const v=d.data();
      const tr=document.createElement("tr");
      tr.innerHTML=`
        <td>${v.name||""}</td>
        <td>${v.email||""}</td>
        <td>${v.message||""}</td>
        <td>${v.date?.toDate?.()?.toLocaleDateString()||""}</td>
        <td>
          <button class="delete action-btn" data-id="${d.id}" data-action="delete">Delete</button>
        </td>`;
      inquiryTable.appendChild(tr);
      tr.querySelector('[data-action="delete"]').onclick = async ()=>{if(confirm("Delete inquiry?")) await deleteDoc(doc(db,"inquiries",d.id))};
    });
  });
}

/* ---------- Notices CRUD ---------- */
const noticeTable = $("notice-table");
function loadNotices(){
  if(!noticeTable) return;
  onSnapshot(collection(db, 'notices'), snap => {
    noticeTable.innerHTML = '';
    snap.forEach(d => {
      const v = d.data();
      const tr = document.createElement('tr');
      const dateStr = v.date?.toDate?.()?.toLocaleDateString() || '';
      const fileLink = v.fileUrl ? `<a href="${v.fileUrl}" target="_blank">File</a>` : '';
      tr.innerHTML = `
        <td>${v.title||''}</td>
        <td>${dateStr}</td>
        <td>${fileLink}</td>
        <td>
          <button class="delete action-btn" data-id="${d.id}" data-action="delete">Delete</button>
        </td>`;
      noticeTable.appendChild(tr);
      tr.querySelector('[data-action="delete"]').onclick = async ()=>{
        if(confirm('Delete notice?')) await deleteDoc(doc(db, 'notices', d.id));
      };
    });
  });
}

$("add-notice-btn")?.addEventListener('click', ()=>{
  openModal('Add Notice', `
    <label>Title</label><input id="n-title" required>
    <label>Body</label><textarea id="n-body"></textarea>
    <label>Date</label><input id="n-date" type="date" required>
    <label>File URL (optional)</label><input id="n-file">
    <button class="btn-primary full">Save</button>
  `, async ()=>{
    const title = $("n-title").value.trim();
    const body = $("n-body").value.trim();
    const date = new Date($("n-date").value);
    const fileUrl = $("n-file").value.trim();
    await addDoc(collection(db, 'notices'), { title, body, date, fileUrl: fileUrl||null, createdAt: serverTimestamp() });
    closeModal();
  });
});

/* ---------- Schedules CRUD ---------- */
$("add-schedule-btn")?.addEventListener('click', async ()=>{
  await refreshCaches();
  openModal('Add Schedule', `
    <label>Course</label><select id="s-course">${CACHE.courses.map(c=>`<option value="${c.id}">${c.title}</option>`).join('')}</select>
    <label>Batch (optional)</label><select id="s-batch"><option value="">None</option>${CACHE.batches.map(b=>`<option value="${b.id}">${b.name}</option>`).join('')}</select>
    <label>Start</label><input id="s-start" type="datetime-local" required>
    <label>End</label><input id="s-end" type="datetime-local" required>
    <label>Location / Link</label><input id="s-location">
    <label>Instructor Name</label><input id="s-instructor">
    <button class="btn-primary full">Save</button>
  `, async ()=>{
    const courseId = $("s-course").value;
    const batchId = $("s-batch").value;
    const start = new Date($("s-start").value);
    const end = new Date($("s-end").value);
    const location = $("s-location").value.trim();
    const instructor = $("s-instructor").value.trim();
    await addDoc(collection(db, 'schedules'), {
      courseId, courseName: (CACHE.courses.find(c=>c.id===courseId)||{}).title||'',
      batchId: batchId||null,
      start, end, location, instructor,
      createdAt: serverTimestamp()
    });
    closeModal();
  });
});

function loadSchedulesIntoCalendar(){
  const calendarEl = $("calendar");
  if(!calendarEl) return;
  onSnapshot(collection(db, 'schedules'), snap => {
    const scheduleEvents = [];
    snap.forEach(d => {
      const v = d.data();
      scheduleEvents.push({
        id: d.id,
        title: `${v.courseName||''} – ${v.instructor||'N/A'}`,
        start: v.start?.toDate?.() || new Date(),
        end: v.end?.toDate?.() || new Date(),
        extendedProps: { location: v.location||'', schedule: v }
      });
    });

    if (window.calendar) window.calendar.destroy();
    window.calendar = new FullCalendar.Calendar(calendarEl, {
      initialView: 'dayGridMonth',
      headerToolbar: { left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek' },
      events: [
        ...CACHE.batches.map(b => ({
          id: b.id,
          title: `${b.name}`,
          start: b.startDate?.toDate?.() || new Date(),
          end: b.endDate?.toDate?.() || new Date(),
          extendedProps: { location: b.location||'', batch: b }
        })),
        ...scheduleEvents
      ]
    });
    window.calendar.render();
  });
}

/* ---------- Initialization ---------- */
(async function initFull(){
  await refreshCaches();
  loadApplications();
  loadStudents();
  loadCourses();
  loadModules();
  loadBatches();
  loadInstructors();
  loadPayments();
  loadInquiries();
  loadNotices();
  loadSchedulesIntoCalendar();
})();