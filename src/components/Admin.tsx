import React, { useState } from 'react';
import { AppState, UserRole, Employee, Shift, ShiftModule, TimeLog, TravelRequest, FunctionalRole } from '../types'; 
import { db } from '../firebase';
import { doc, updateDoc, setDoc, deleteDoc, addDoc, collection } from 'firebase/firestore';
import { Check, X, Download, Users, Calendar, DollarSign, Plus, Save, Edit2, Settings, Mail, Trash2, Briefcase, Plane, FileText, Paperclip, Archive, RefreshCw } from 'lucide-react';

// --- THE EXTENDED INTERFACE ---
export interface ExtendedEmployee extends Omit<Employee, 'functionalRole'> {
  functionalRole: string;
  status: 'active' | 'archived';
  aedc_allocation: number;
  wff_allocation: number;
  fringe_rate: number;
}

interface AdminProps {
  state: AppState;
  currentUserEmail: string;
  role: UserRole;
}

export const Admin: React.FC<AdminProps> = ({ state, currentUserEmail, role }) => {
  const [activeTab, setActiveTab] = useState<'approvals' | 'staff' | 'schedule' | 'budget' | 'config' | 'cpa'>('approvals');
  
  // --- THE THREE-WAY TOGGLE STATE ---
  const [budgetFocus, setBudgetFocus] = useState<'AEDC' | 'WFF' | 'PROGRAM'>('PROGRAM');
  
  // --- MODAL & EDIT STATES ---
  const [showShiftModal, setShowShiftModal] = useState(false);
  const [editingEmpId, setEditingEmpId] = useState<string | null>(null);
  const [editEmpForm, setEditEmpForm] = useState<Partial<ExtendedEmployee>>({});

  // --- ADD NEW EMPLOYEE STATE & FUNCTION ---
  const [newEmployee, setNewEmployee] = useState<Partial<ExtendedEmployee>>({ role: 'EMPLOYEE' });

  const handleAddEmployee = async () => {
    if (!newEmployee.firstName || !newEmployee.lastName || !newEmployee.email) {
      alert("Please fill in the First Name, Last Name, and Email.");
      return;
    }
    try {
      const aedc = newEmployee.aedc_allocation || 0;
      const wff = newEmployee.wff_allocation || 0;
      
      await addDoc(collection(db, 'employees'), {
        ...newEmployee,
        plannedProgramBudget: aedc + wff,
        status: 'active'
      });
      setNewEmployee({ role: 'EMPLOYEE' });
      alert("Team member added successfully!");
    } catch (err) {
      console.error(err);
      alert("Failed to add team member.");
    }
  };

  const saveEmployeeEdit = async () => {
    if (!editingEmpId) return;
    try {
      const aedc = editEmpForm.aedc_allocation || 0;
      const wff = editEmpForm.wff_allocation || 0;
      
      await updateDoc(doc(db, 'employees', editingEmpId), {
        ...editEmpForm,
        plannedProgramBudget: aedc + wff
      });
      setEditingEmpId(null);
      alert('Profile updated successfully.');
    } catch (err) {
      console.error(err);
      alert('Failed to update profile.');
    }
  };
  const [newShift, setNewShift] = useState<Partial<Shift>>({
    name: '', plannedStart: '', plannedEnd: '', plannedBudget: 0, modules: []
  });

  const [editingShift, setEditingShift] = useState<number | null>(null);
  const [editShiftForm, setEditShiftForm] = useState<Partial<Shift>>({});

  // --- UPDATED NEW USER STATE ---
  const [newUser, setNewUser] = useState({ 
    firstName: '', lastName: '', email: '', 
    role: 'EMPLOYEE' as UserRole, 
    functionalRole: '' as FunctionalRole | '', 
    wage: 0, 
    companyName: '',
    aedc_allocation: 0,
    wff_allocation: 0,
    fringe_rate: 0.18
  });

  const [tempTooltips, setTempTooltips] = useState(state.tooltips);

  // --- REJECTION STATES ---
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  // --- ACTIONS ---
  const handleApprove = async (collectionName: string, id: string, status: string) => {
    await updateDoc(doc(db, collectionName, id), { status });
    if (status === 'Approved') {
      try {
        const financialRef = doc(db, 'system', 'financials');
        let spendToAdd = 0;

        if (collectionName === 'timeLogs') {
          const log = state.timeLogs.find(l => l.id === id);
          if (log) {
            if (log.totalCost) {
              spendToAdd += log.totalCost;
            } else {
              const staffMember = state.employees.find(e => e.id === log.employeeId);
              if (staffMember) {
                const rate = staffMember.wage > 0 ? staffMember.wage : (staffMember.plannedProgramBudget / (staffMember.fteOperationalHours || 1));
                spendToAdd += (log.actualHours * rate);
              }
            }
            spendToAdd += (log.equipmentCost || 0) + (log.suppliesCost || 0) + ((log as any).marketingCost || 0);
          }
        }

        if (collectionName === 'travelRequests') {
          const travel = state.travelRequests.find(t => t.id === id);
          if (travel && travel.totalReimbursement) {
            spendToAdd += travel.totalReimbursement;
          }
        }

        if (spendToAdd > 0) {
          await updateDoc(financialRef, {
            totalActualSpend: ((state as any).totalActualSpend || 0) + spendToAdd
          });
        }
      } catch (err) {
        console.error("Financial update error:", err);
      }
    }
  };

  const handleReject = async (collectionName: string, id: string) => {
    if (!rejectionReason.trim()) return alert("Please provide a reason for rejection.");
    try {
      const logRef = doc(db, collectionName, id);
      await updateDoc(logRef, {
        status: 'Rejected',
        rejectionReason: rejectionReason,
        updatedAt: new Date().toISOString()
      });
      setRejectingId(null);
      setRejectionReason('');
    } catch (error) {
      console.error("Error rejecting entry:", error);
    }
  };

  // --- NEW ARCHIVE FUNCTION ---
  const handleToggleArchive = async (empId: string, currentStatus: string) => {
    const newStatus = currentStatus === 'archived' ? 'active' : 'archived';
    await updateDoc(doc(db, 'employees', empId), { status: newStatus });
  };

  // --- UPDATED ADD USER FUNCTION (STACKED BUDGET MATH) ---
  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUser.email || !newUser.firstName || !newUser.functionalRole) return alert("Missing required fields");
    try {
      await setDoc(doc(db, 'employees', newUser.email), {
        ...newUser,
        id: newUser.email,
        status: 'active',
        plannedProgramBudget: (newUser.aedc_allocation || 0) + (newUser.wff_allocation || 0)
      });
      setNewUser({ firstName: '', lastName: '', email: '', role: 'EMPLOYEE' as UserRole, functionalRole: '', wage: 0, companyName: '', aedc_allocation: 0, wff_allocation: 0, fringe_rate: 0.18 });
      alert("Member added successfully!");
    } catch (error) { console.error("Error adding user:", error); }
  };

  const saveEmpEdit = async () => {
    if(!editingEmpId) return;
    await updateDoc(doc(db, 'employees', editingEmpId), editEmpForm);
    setEditingEmpId(null);
  };

  const handleCreateShift = async () => {
    const id = Date.now();
    if (!newShift.name) return alert("Please enter a name");
    await setDoc(doc(db, 'shifts', id.toString()), { ...newShift, id });
    setNewShift({ name: '', plannedStart: '', plannedEnd: '', plannedBudget: 0, modules: [] });
    setShowShiftModal(false);
  };

  const handleDeleteShift = async (id: number) => {
    if (window.confirm("Are you sure?")) {
      await deleteDoc(doc(db, 'shifts', id.toString()));
    }
  };

  const addModuleToNewShift = () => {
    const mods = [...(newShift.modules || []), { id: `m${Date.now()}`, name: '', plannedStart: '', plannedEnd: '' }];
    setNewShift({ ...newShift, modules: mods as ShiftModule[] });
  };

  const saveShiftEdit = async () => {
    if(!editingShift) return;
    await updateDoc(doc(db, 'shifts', editingShift.toString()), editShiftForm);
    setEditingShift(null);
  };

  const generateCPAExport = () => {
    // 1. Updated Headers for Phase 4 (Added Funding Source, Functional Role, and Fringe)
    const headers = [
      "Type", "Funding Source", "Week Ending", "Employee", "System Role", "Functional Role", 
      "Category", "Base Labor", "Fringe (18%)", "Total Labor", "Equipment", "Supplies", "Travel", "Total Cost", "Receipts"
    ];

    const rows = state.timeLogs.filter(l => l.status === 'Approved').map(l => {
      const emp = state.employees.find(e => e.id === l.employeeId);
      const rate = emp?.wage || ((emp?.plannedProgramBudget||0) / (emp?.fteOperationalHours||1));
      const baseLabor = l.totalCost || (l.actualHours * rate);
      
      // Phase 4 Fringe Math: Apply 18% only if it's an AEDC log
      const fringeCost = baseLabor * 0.18;
      const totalLabor = baseLabor + fringeCost;

      const totalRowCost = totalLabor + (l.equipmentCost || 0) + (l.suppliesCost || 0) + ((l as any).marketingCost || 0);

      return [
        "PAYROLL", 
        l.fundSource || "UNASSIGNED", 
        l.weekEnding, 
        `${emp?.firstName} ${emp?.lastName}`, 
        emp?.role, 
        (emp as any)?.functionalRole?.replace('_', ' ') || "N/A", 
        l.budgetCategory, 
        baseLabor.toFixed(2), 
        fringeCost.toFixed(2), 
        totalLabor.toFixed(2), 
        (l.equipmentCost || 0).toFixed(2), 
        (l.suppliesCost || 0).toFixed(2), 
        0, 
        totalRowCost.toFixed(2), 
        `${l.equipmentReceiptUrl || ''} ${l.suppliesReceiptUrl || ''}`.trim()
      ];
    });

    state.travelRequests.filter(r => r.status === 'Approved').forEach(r => {
      const emp = state.employees.find(e => e.id === r.employeeId);
      rows.push([
        "TRAVEL", 
        r.fundSource || "UNASSIGNED", 
        r.weekEnding, 
        `${emp?.firstName} ${emp?.lastName}`, 
        emp?.role, 
        (emp as any)?.functionalRole?.replace('_', ' ') || "N/A", 
        "Travel", 
        0, 0, 0, 0, 0, // Labor, Equip, and Supplies are 0 for travel rows
        r.totalReimbursement.toFixed(2), 
        r.totalReimbursement.toFixed(2), 
        r.attachmentUrl || ''
      ]);
    });

    const csvContent = "data:text/csv;charset=utf-8," + headers.join(",") + "\n" + rows.map(e => e.join(",")).join("\n");
    window.open(encodeURI(csvContent));
  };

  // --- SHIFT ALLOCATION ENGINE ---
  const calculateShiftActuals = (shift: Shift, allTimeLogs: TimeLog[], allTravel: TravelRequest[]) => {
    if (!shift.actualStart || !shift.actualEnd) return 0;

    const shiftStart = new Date(shift.actualStart).getTime();
    const shiftEnd = new Date(shift.actualEnd).getTime();

    const timeActuals = allTimeLogs.filter(log => {
        if (log.status !== 'Approved') return false;
        const weekEndDate = new Date(log.weekEnding).getTime();
        const weekStartDate = weekEndDate - (6 * 24 * 60 * 60 * 1000); 
        return (shiftStart <= weekEndDate) && (shiftEnd >= weekStartDate);
    }).reduce((sum, log) => {
        const emp = state.employees.find(e => e.id === log.employeeId);
        const rate = emp?.wage || ((emp?.plannedProgramBudget || 0) / (emp?.fteOperationalHours || 1));
        const baseLabor = log.totalCost || (log.actualHours * rate);
        const fringe = baseLabor * 0.18;
        return sum + baseLabor + fringe + (log.equipmentCost || 0) + (log.suppliesCost || 0) + ((log as any).marketingCost || 0);
    }, 0);

    const travelActuals = allTravel.filter(req => {
        if (req.status !== 'Approved') return false;
        const weekEndDate = new Date(req.weekEnding).getTime();
        const weekStartDate = weekEndDate - (6 * 24 * 60 * 60 * 1000);
        return (shiftStart <= weekEndDate) && (shiftEnd >= weekStartDate);
    }).reduce((sum, req) => sum + req.totalReimbursement, 0);

    return timeActuals + travelActuals;
  };

  const calculateUncategorizedSpend = () => {
    let total = 0;
    const isUncategorized = (weekEnding: string) => {
      const weekEndDate = new Date(weekEnding).getTime();
      const weekStartDate = weekEndDate - (6 * 24 * 60 * 60 * 1000);
      return !state.shifts.some(shift => {
          if (!shift.actualStart || !shift.actualEnd) return false;
          const sStart = new Date(shift.actualStart).getTime();
          const sEnd = new Date(shift.actualEnd).getTime();
          return (sStart <= weekEndDate) && (sEnd >= weekStartDate);
      });
    };

    state.timeLogs.filter(l => l.status === 'Approved' && isUncategorized(l.weekEnding)).forEach(log => {
        const emp = state.employees.find(e => e.id === log.employeeId);
        const rate = emp?.wage || ((emp?.plannedProgramBudget || 0) / (emp?.fteOperationalHours || 1));
        const baseLabor = log.totalCost || (log.actualHours * rate);
        const fringe = baseLabor * 0.18;
        total += baseLabor + fringe + (log.equipmentCost || 0) + (log.suppliesCost || 0) + ((log as any).marketingCost || 0);
    });

    state.travelRequests.filter(r => r.status === 'Approved' && isUncategorized(r.weekEnding)).forEach(req => {
        total += req.totalReimbursement;
    });

    return total;
  };
  const uncategorizedTotal = calculateUncategorizedSpend(); 
  
  const isManager = role === 'MANAGER';
  const isAdmin = role === 'ADMIN' || role === 'MASTER_ADMIN';
  const pendingLogs = state.timeLogs.filter(l => isAdmin ? (l.status === 'Pending' || l.status === 'Pending Manager') : isManager ? l.status === 'Pending Manager' : false);
  const pendingTravels = state.travelRequests.filter(r => isAdmin ? (r.status === 'Pending' || r.status === 'Pending Manager') : isManager ? r.status === 'Pending Manager' : false);

  // --- UI RENDER ---
  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20">
      
      {/* TAB NAV & THREE-WAY TOGGLE */}
      <div className="flex flex-col md:flex-row justify-between items-center gap-4 bg-white dark:bg-ramp-surface p-2 rounded shadow no-print">
        <div className="flex flex-wrap gap-2">
          {['approvals', 'staff', 'schedule', 'budget', 'config', 'cpa'].map(t => (
            <button key={t} onClick={()=>setActiveTab(t as any)} className={`capitalize px-4 py-2 rounded font-bold text-xs ${activeTab===t ? 'bg-black text-white' : 'text-gray-500'}`}>
              {t === 'staff' ? 'Staff & Partners' : t}
            </button>
          ))}
        </div>

        {/* THE THREE-WAY TOGGLE (Visible on Budget & Approvals) */}
        {(activeTab === 'budget' || activeTab === 'approvals') && (
            <div className="flex items-center gap-2 bg-gray-100 dark:bg-gray-800 p-1 rounded-lg border dark:border-gray-700">
                {['AEDC', 'WFF', 'PROGRAM'].map((mode) => (
                    <button
                        key={mode}
                        onClick={() => setBudgetFocus(mode as any)}
                        className={`px-4 py-1.5 rounded-md font-bold text-[10px] uppercase transition-all ${
                            budgetFocus === mode 
                            ? 'bg-white dark:bg-ramp-gold text-black shadow-sm' 
                            : 'text-gray-500 hover:text-gray-700'
                        }`}
                    >
                        {mode === 'PROGRAM' ? 'Full Program' : mode}
                    </button>
                ))}
            </div>
        )}
      </div>

      {/* APPROVALS TAB */}
      {activeTab === 'approvals' && (
        <div className="space-y-6">
          
          {/* TIME LOGS & EXPENSES */}
          <div className="bg-white dark:bg-ramp-surface p-6 rounded shadow">
             <h3 className="font-bold mb-4 dark:text-white uppercase text-xs tracking-widest text-ramp-gold flex items-center gap-2">
               <FileText size={16}/> Pending Timesheets & Expenses
             </h3>
             {pendingLogs.length === 0 && <p className="text-gray-400 italic">No pending requests.</p>}
             {pendingLogs.map(l => (
               <div key={l.id} className="flex flex-col md:flex-row justify-between items-start md:items-center p-4 border-b dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                 <div className="space-y-1 mb-2 md:mb-0">
                    <div className="flex items-center gap-2">
                       <p className="font-bold dark:text-white">{state.employees.find(e=>e.id===l.employeeId)?.firstName} {state.employees.find(e=>e.id===l.employeeId)?.lastName}</p>
                       <span className="text-[10px] bg-gray-100 dark:bg-gray-800 text-gray-500 px-2 py-0.5 rounded uppercase">{l.budgetCategory}</span>
                    </div>
                    <p className="text-xs text-gray-500 font-mono">Week Ending: {l.weekEnding}</p>
                    
                    {/* VISIBLE EXPENSES */}
                    <div className="flex flex-wrap gap-2 mt-2">
                       <span className="text-xs bg-blue-50 text-blue-700 px-2 py-1 rounded font-bold border border-blue-100">
                          Hours: {l.actualHours}
                       </span>
                       {(l.equipmentCost || 0) > 0 && (
                          <a href={l.equipmentReceiptUrl} target="_blank" rel="noreferrer" className="text-xs bg-purple-50 text-purple-700 px-2 py-1 rounded font-bold border border-purple-100 flex items-center gap-1 hover:underline">
                            <Paperclip size={10}/> Equip: ${l.equipmentCost}
                          </a>
                       )}
                       {(l.suppliesCost || 0) > 0 && (
                          <a href={l.suppliesReceiptUrl} target="_blank" rel="noreferrer" className="text-xs bg-orange-50 text-orange-700 px-2 py-1 rounded font-bold border border-orange-100 flex items-center gap-1 hover:underline">
                            <Paperclip size={10}/> Supplies: ${l.suppliesCost}
                          </a>
                       )}
                       {/* NEW MARKETING BADGE */}
                       {( (l as any).marketingCost || 0) > 0 && (
                          <a href={(l as any).marketingReceiptUrl} target="_blank" rel="noreferrer" className="text-xs bg-pink-50 text-pink-700 px-2 py-1 rounded font-bold border border-pink-100 flex items-center gap-1 hover:underline">
                            <Paperclip size={10}/> Mktg: ${(l as any).marketingCost}
                          </a>
                       )}
                    </div>
                 </div>
                <div className="flex flex-col gap-2 w-full md:w-auto">
                  {rejectingId === l.id ? (
                    <div className="flex flex-col gap-2 min-w-[250px] bg-red-50 dark:bg-red-900/10 p-3 rounded border border-red-200">
                      <textarea
                        value={rejectionReason}
                        onChange={(e) => setRejectionReason(e.target.value)}
                        placeholder="Why is this being rejected?"
                        className="text-xs p-2 border rounded dark:bg-black dark:text-white focus:ring-1 focus:ring-red-500 outline-none"
                        rows={2}
                        autoFocus
                      />
                      <div className="flex gap-2">
                        <button 
                          onClick={() => handleReject('timeLogs', l.id)} 
                          className="flex-1 px-2 py-1 bg-red-600 text-white rounded text-[10px] font-bold uppercase hover:bg-red-700"
                        >
                          Confirm Reject
                        </button>
                        <button 
                          onClick={() => { setRejectingId(null); setRejectionReason(''); }} 
                          className="flex-1 px-2 py-1 bg-gray-200 text-gray-700 rounded text-[10px] font-bold uppercase hover:bg-gray-300"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <button 
                        onClick={() => handleApprove('timeLogs', l.id, isManager ? 'Pending' : 'Approved')} 
                        className="flex-1 md:flex-none px-4 py-2 bg-green-500 hover:bg-green-600 text-white rounded font-bold flex items-center justify-center gap-2 text-xs uppercase"
                      >
                        <Check size={14}/> Approve
                      </button>
                      <button 
                        onClick={() => setRejectingId(l.id)} 
                        className="flex-1 md:flex-none px-4 py-2 bg-red-500 hover:bg-red-600 text-white rounded font-bold flex items-center justify-center gap-2 text-xs uppercase"
                      >
                        <X size={14}/> Reject
                      </button>
                    </div>
                  )}
                </div>
               </div>
             ))}
          </div>

          {/* TRAVEL REQUESTS */}
          <div className="bg-white dark:bg-ramp-surface p-6 rounded shadow border-l-4 border-blue-500">
            <h3 className="font-bold mb-4 dark:text-white uppercase text-xs tracking-widest text-blue-500 flex items-center gap-2">
              <Plane size={16}/> Pending Travel
            </h3>
            {pendingTravels.length === 0 && <p className="text-gray-400 italic">No pending travel requests.</p>}
            {pendingTravels.map(t => (
              <div key={t.id} className="flex flex-col md:flex-row justify-between items-start md:items-center p-4 border-b dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800/50">
                <div className="mb-2 md:mb-0">
                  <p className="font-bold dark:text-white">
                    {state.employees.find(e => e.id === t.employeeId)?.firstName} {state.employees.find(e => e.id === t.employeeId)?.lastName}
                  </p>
                  <p className="text-xs text-gray-500 mb-2">Week: {t.weekEnding}</p>
                  <div className="flex gap-2">
                     <span className="text-xs bg-green-50 text-green-700 px-2 py-1 rounded font-bold border border-green-100">Total: ${t.totalReimbursement?.toFixed(2)}</span>
                     {t.attachmentUrl && (
                        <a href={t.attachmentUrl} target="_blank" rel="noreferrer" className="text-xs text-blue-500 underline flex items-center gap-1"><Paperclip size={10}/> View Receipt</a>
                     )}
                  </div>
                </div>
                <div className="flex flex-col gap-2 w-full md:w-auto">
                  {rejectingId === t.id ? (
                    <div className="flex flex-col gap-2 min-w-[250px] bg-red-50 dark:bg-red-900/10 p-3 rounded border border-red-200">
                      <textarea
                        value={rejectionReason}
                        onChange={(e) => setRejectionReason(e.target.value)}
                        placeholder="Reason for travel rejection..."
                        className="text-xs p-2 border rounded dark:bg-black dark:text-white focus:ring-1 focus:ring-red-500 outline-none"
                        rows={2}
                        autoFocus
                      />
                      <div className="flex gap-2">
                        <button 
                          onClick={() => handleReject('travelRequests', t.id)} 
                          className="flex-1 px-2 py-1 bg-red-600 text-white rounded text-[10px] font-bold uppercase hover:bg-red-700"
                        >
                          Confirm Reject
                        </button>
                        <button 
                          onClick={() => { setRejectingId(null); setRejectionReason(''); }} 
                          className="flex-1 px-2 py-1 bg-gray-200 text-gray-700 rounded text-[10px] font-bold uppercase hover:bg-gray-300"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <button 
                        onClick={() => handleApprove('travelRequests', t.id, 'Approved')} 
                        className="flex-1 md:flex-none px-4 py-2 bg-green-500 hover:bg-green-600 text-white rounded font-bold flex items-center justify-center gap-2 text-xs uppercase"
                      >
                        <Check size={14}/> Approve
                      </button>
                      <button 
                        onClick={() => setRejectingId(t.id)} 
                        className="flex-1 md:flex-none px-4 py-2 bg-red-500 hover:bg-red-600 text-white rounded font-bold flex items-center justify-center gap-2 text-xs uppercase"
                      >
                        <X size={14}/> Reject
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

{/* STAFF & PARTNERS TAB */}
      {activeTab === 'staff' && (
        <div className="space-y-6">
          {/* ADD NEW MEMBER FORM */}
          <div className="bg-white dark:bg-ramp-surface p-6 rounded shadow border dark:border-gray-800">
            <h3 className="font-bold mb-4 dark:text-white uppercase text-xs tracking-widest text-ramp-gold">Add Team Member or Partner</h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <input placeholder="First Name" className="p-2 bg-gray-50 dark:bg-black border dark:border-gray-700 rounded dark:text-white" 
                value={newEmployee.firstName || ''} onChange={e=>setNewEmployee({...newEmployee, firstName: e.target.value})} />
              <input placeholder="Last Name" className="p-2 bg-gray-50 dark:bg-black border dark:border-gray-700 rounded dark:text-white" 
                value={newEmployee.lastName || ''} onChange={e=>setNewEmployee({...newEmployee, lastName: e.target.value})} />
              <input placeholder="Email" className="p-2 bg-gray-50 dark:bg-black border dark:border-gray-700 rounded dark:text-white" 
                value={newEmployee.email || ''} onChange={e=>setNewEmployee({...newEmployee, email: e.target.value})} />
              
              <select className="p-2 bg-gray-50 dark:bg-black border dark:border-gray-700 rounded dark:text-white text-sm"
                value={newEmployee.role} onChange={e=>setNewEmployee({...newEmployee, role: e.target.value as UserRole})}>
                <option value="ADMIN">System Admin</option>
                <option value="MANAGER">Manager / Director</option>
                <option value="EMPLOYEE">Grant Staff</option>
                <option value="INDUSTRY_PARTNER">Industry Partner (Contractor)</option>
              </select>
            </div>

            {/* CONDITIONAL HR FIELDS */}
            <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mt-4 bg-gray-50 dark:bg-gray-800/50 p-4 rounded border dark:border-gray-700">
              {newEmployee.role === 'INDUSTRY_PARTNER' ? (
                <div className="md:col-span-5">
                  <label className="text-[10px] font-bold text-gray-500 uppercase">Company Name</label>
                  <input placeholder="Enter Partner Company Name" className="w-full p-2 mt-1 bg-white dark:bg-black border dark:border-gray-700 rounded dark:text-white"
                    value={(newEmployee as any).functionalRole || ''} onChange={e=>setNewEmployee({...newEmployee, functionalRole: e.target.value})} />
                </div>
              ) : (
                <>
                  <div>
                    <label className="text-[10px] font-bold text-gray-500 uppercase">System Title</label>
                    <select className="w-full p-2 mt-1 bg-white dark:bg-black border dark:border-gray-700 rounded dark:text-white text-sm"
                      value={(newEmployee as any).functionalRole || ''} onChange={e=>setNewEmployee({...newEmployee, functionalRole: e.target.value})}>
                      <option value="">Select Title...</option>
                      <option value="PROGRAM_DIRECTOR">Program Director</option>
                      <option value="PROGRAM_ADMIN">Program Admin</option>
                      <option value="PROGRAM_COORDINATOR">Program Coordinator</option>
                      <option value="DATA_ANALYST">Data Analyst</option>
                      <option value="GRANT_STAFF">Grant Staff</option>
                      <option value="COACH">Coach</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-gray-500 uppercase">Hourly Rate ($)</label>
                    <input type="number" placeholder="0.00" className="w-full p-2 mt-1 bg-white dark:bg-black border dark:border-gray-700 rounded dark:text-white"
                      value={newEmployee.wage || ''} onChange={e=>setNewEmployee({...newEmployee, wage: parseFloat(e.target.value)})} />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-gray-500 uppercase">Total FTE Hours</label>
                    <input type="number" placeholder="e.g. 1040" className="w-full p-2 mt-1 bg-white dark:bg-black border dark:border-gray-700 rounded dark:text-white"
                      value={newEmployee.fteOperationalHours || ''} onChange={e=>setNewEmployee({...newEmployee, fteOperationalHours: parseFloat(e.target.value)})} />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-blue-500 uppercase">AEDC Allocation</label>
                    <input type="number" placeholder="0.00" className="w-full p-2 mt-1 bg-blue-50 dark:bg-blue-900/20 border dark:border-blue-800 rounded dark:text-white"
                      value={newEmployee.aedc_allocation || ''} onChange={e=>setNewEmployee({...newEmployee, aedc_allocation: parseFloat(e.target.value)})} />
                    {(newEmployee.aedc_allocation ?? 0) > 0 && <p className="text-[10px] text-gray-400 mt-1">+ ${((newEmployee.aedc_allocation || 0) * 0.18).toFixed(2)} Fringe</p>}
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-green-500 uppercase">WFF Allocation</label>
                    <input type="number" placeholder="0.00" className="w-full p-2 mt-1 bg-green-50 dark:bg-green-900/20 border dark:border-green-800 rounded dark:text-white"
                      value={newEmployee.wff_allocation || ''} onChange={e=>setNewEmployee({...newEmployee, wff_allocation: parseFloat(e.target.value)})} />
                    {(newEmployee.wff_allocation ?? 0) > 0 && <p className="text-[10px] text-gray-400 mt-1">+ ${((newEmployee.wff_allocation || 0) * 0.18).toFixed(2)} Fringe</p>}
                  </div>
                </>
              )}
            </div>

            <div className="mt-4 flex justify-end">
              <button onClick={handleAddEmployee} className="bg-ramp-gold text-black px-6 py-2 rounded font-bold flex items-center gap-2">
                <Users size={18}/> Add To Directory
              </button>
            </div>
          </div>

          {/* TEAM DIRECTORY WITH INLINE EDITING */}
          <div className="bg-white dark:bg-ramp-surface p-6 rounded shadow border dark:border-gray-800 overflow-x-auto">
            <h3 className="font-bold mb-4 dark:text-white uppercase text-xs tracking-widest text-ramp-gold">Active Directory</h3>
            <table className="w-full text-left text-sm">
              <thead className="text-gray-500 text-[10px] uppercase border-b dark:border-gray-800">
                <tr>
                  <th className="py-2">Name</th>
                  <th className="py-2">Role / Title</th>
                  <th className="py-2">Hourly Rate</th>
                  <th className="py-2">Allocations (AEDC / WFF)</th>
                  <th className="py-2">Total Base</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {state.employees.map(emp => {
                  const isEditing = editingEmpId === emp.id;
                  
                  return (
                    <tr key={emp.id} className="border-b dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/50">
                      {isEditing ? (
                        <>
                          <td className="py-2 pr-2">
                            <input className="w-full p-1 bg-gray-50 dark:bg-black border dark:border-gray-700 rounded dark:text-white text-xs mb-1" value={editEmpForm.firstName || ''} onChange={e=>setEditEmpForm({...editEmpForm, firstName: e.target.value})}/>
                            <input className="w-full p-1 bg-gray-50 dark:bg-black border dark:border-gray-700 rounded dark:text-white text-xs" value={editEmpForm.lastName || ''} onChange={e=>setEditEmpForm({...editEmpForm, lastName: e.target.value})}/>
                          </td>
                          <td className="py-2 pr-2">
                            {emp.role === 'INDUSTRY_PARTNER' ? (
                                <input placeholder="Company Name" className="w-full p-1 bg-gray-50 dark:bg-black border dark:border-gray-700 rounded dark:text-white text-xs" value={(editEmpForm as any).functionalRole || ''} onChange={e=>setEditEmpForm({...editEmpForm, functionalRole: e.target.value})}/>
                            ) : (
                                <select className="w-full p-1 bg-gray-50 dark:bg-black border dark:border-gray-700 rounded dark:text-white text-xs" 
                                  value={(editEmpForm as any).functionalRole || ''} onChange={e=>setEditEmpForm({...editEmpForm, functionalRole: e.target.value})}>
                                  <option value="PROGRAM_DIRECTOR">Program Director</option>
                                  <option value="PROGRAM_ADMIN">Program Admin</option>
                                  <option value="PROGRAM_COORDINATOR">Program Coordinator</option>
                                  <option value="DATA_ANALYST">Data Analyst</option>
                                  <option value="GRANT_STAFF">Grant Staff</option>
                                  <option value="COACH">Coach</option>
                                </select>
                            )}
                          </td>
                          <td className="py-2 pr-2">
                            {emp.role !== 'INDUSTRY_PARTNER' && <input type="number" className="w-20 p-1 bg-gray-50 dark:bg-black border dark:border-gray-700 rounded dark:text-white text-xs" value={editEmpForm.wage || ''} onChange={e=>setEditEmpForm({...editEmpForm, wage: parseFloat(e.target.value)})}/>}
                          </td>
                          <td className="py-2 pr-2 flex gap-2">
                            {emp.role !== 'INDUSTRY_PARTNER' && (
                                <>
                                  <input type="number" placeholder="AEDC" className="w-20 p-1 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded dark:text-white text-xs" value={editEmpForm.aedc_allocation || ''} onChange={e=>setEditEmpForm({...editEmpForm, aedc_allocation: parseFloat(e.target.value)})}/>
                                  <input type="number" placeholder="WFF" className="w-20 p-1 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded dark:text-white text-xs" value={editEmpForm.wff_allocation || ''} onChange={e=>setEditEmpForm({...editEmpForm, wff_allocation: parseFloat(e.target.value)})}/>
                                </>
                            )}
                          </td>
                          <td className="py-2 pr-2 text-xs font-bold text-gray-500">
                             {emp.role === 'INDUSTRY_PARTNER' ? '-' : `$${((editEmpForm.aedc_allocation || 0) + (editEmpForm.wff_allocation || 0)).toLocaleString()}`}
                          </td>
                          <td className="py-2 flex gap-2">
                            <button onClick={saveEmployeeEdit} className="text-green-500 hover:bg-green-50 dark:hover:bg-gray-800 p-2 rounded"><Save size={16}/></button>
                            <button onClick={()=>setEditingEmpId(null)} className="text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 p-2 rounded"><X size={16}/></button>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="py-3 font-bold dark:text-white">
                            {emp.firstName} {emp.lastName}
                            <div className="text-[10px] text-gray-500 font-normal">{emp.email}</div>
                          </td>
                          <td className="py-3">
                            <span className="text-xs dark:text-white block font-bold">{(emp as any).functionalRole?.replace('_', ' ') || (emp.role === 'INDUSTRY_PARTNER' ? 'Contractor' : 'Staff')}</span>
                            <span className="text-[10px] text-ramp-gold uppercase font-bold">{emp.role.replace('_', ' ')}</span>
                          </td>
                          <td className="py-3 dark:text-white font-mono">
                            {emp.role === 'INDUSTRY_PARTNER' ? '-' : `$${emp.wage?.toFixed(2) || '0.00'}`}
                            {emp.role !== 'INDUSTRY_PARTNER' && <div className="text-[10px] text-gray-500">{emp.fteOperationalHours || 0} FTE Hrs</div>}
                          </td>
                          <td className="py-3">
                            {emp.role === 'INDUSTRY_PARTNER' ? '-' : (
                                <div className="space-y-1">
                                  <div className="text-[10px] font-mono text-blue-600 dark:text-blue-400">AEDC: ${((emp as any).aedc_allocation || 0).toLocaleString()}</div>
                                  <div className="text-[10px] font-mono text-green-600 dark:text-green-400">WFF: ${((emp as any).wff_allocation || 0).toLocaleString()}</div>
                                </div>
                            )}
                          </td>
                          <td className="py-3">
                            {emp.role === 'INDUSTRY_PARTNER' ? '-' : (
                                <div>
                                  <div className="dark:text-white font-mono font-bold">${(emp.plannedProgramBudget || 0).toLocaleString(undefined, {minimumFractionDigits: 2})}</div>
                                </div>
                            )}
                          </td>
                          <td className="py-3">
                            <button onClick={() => { setEditingEmpId(emp.id); setEditEmpForm(emp); }} className="text-blue-500 hover:bg-blue-50 dark:hover:bg-gray-800 p-2 rounded transition-colors">
                              <Edit2 size={16} />
                            </button>
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SCHEDULE TAB */}
      {activeTab === 'schedule' && (
        <div className="space-y-6">
           <div className="flex justify-between items-center bg-white dark:bg-ramp-surface p-4 rounded shadow border dark:border-gray-800">
             <button onClick={()=>setShowShiftModal(true)} className="bg-ramp-gold text-black px-6 py-2 rounded font-bold flex items-center gap-2"><Plus size={18} /> Add New Shift</button>
             
             {/* THE UNCATEGORIZED BUCKET ALERT */}
             {uncategorizedTotal > 0 && (
               <div className="flex items-center gap-3 bg-red-50 dark:bg-red-900/10 border border-red-200 px-4 py-2 rounded">
                 <div className="text-red-500 font-bold text-sm">Uncategorized Spend:</div>
                 <div className="font-mono text-red-600 font-bold">${uncategorizedTotal.toLocaleString(undefined, {minimumFractionDigits: 2})}</div>
                 <div className="text-[10px] text-red-400 max-w-xs leading-tight ml-2">These expenses occurred on dates that do not overlap with any shift's Actual Start/End dates.</div>
               </div>
             )}
           </div>

           {state.shifts.map(shift => (
              <div key={shift.id} className="bg-white dark:bg-ramp-surface p-6 rounded shadow border dark:border-gray-700">
                {editingShift === shift.id ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                       <div><label className="text-[10px] font-bold text-gray-500 uppercase">Name</label><input value={editShiftForm.name} onChange={e=>setEditShiftForm({...editShiftForm, name: e.target.value})} className="w-full p-2 bg-gray-50 dark:bg-black border border-gray-300 dark:border-gray-700 rounded dark:text-white" /></div>
                       <div><label className="text-[10px] font-bold text-gray-500 uppercase">Planned Budget</label><input type="number" value={editShiftForm.plannedBudget} onChange={e=>setEditShiftForm({...editShiftForm, plannedBudget: parseFloat(e.target.value)})} className="w-full p-2 bg-gray-50 dark:bg-black border border-gray-300 dark:border-gray-700 rounded dark:text-white" /></div>
                       <div><label className="text-[10px] font-bold text-gray-500 uppercase">Planned Start</label><input type="date" value={editShiftForm.plannedStart} onChange={e=>setEditShiftForm({...editShiftForm, plannedStart: e.target.value})} className="w-full p-2 bg-gray-50 dark:bg-black border border-gray-300 dark:border-gray-700 rounded dark:text-white" /></div>
                       <div><label className="text-[10px] font-bold text-gray-500 uppercase">Planned End</label><input type="date" value={editShiftForm.plannedEnd} onChange={e=>setEditShiftForm({...editShiftForm, plannedEnd: e.target.value})} className="w-full p-2 bg-gray-50 dark:bg-black border border-gray-300 dark:border-gray-700 rounded dark:text-white" /></div>
                       <div><label className="text-[10px] font-bold text-gray-500 uppercase text-blue-500">Actual Start</label><input type="date" value={editShiftForm.actualStart || ''} onChange={e=>setEditShiftForm({...editShiftForm, actualStart: e.target.value})} className="w-full p-2 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded dark:text-white" /></div>
                       <div><label className="text-[10px] font-bold text-gray-500 uppercase text-blue-500">Actual End</label><input type="date" value={editShiftForm.actualEnd || ''} onChange={e=>setEditShiftForm({...editShiftForm, actualEnd: e.target.value})} className="w-full p-2 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded dark:text-white" /></div>
                    </div>
                    
                    {/* Module Logic (Kept Intact) */}
                    <div className="space-y-2 border-t dark:border-gray-800 pt-4">
                       <h4 className="font-bold text-xs text-ramp-gold">Modules</h4>
                       {editShiftForm.modules?.map((mod, idx) => (
                          <div key={idx} className="grid grid-cols-3 gap-2">
                             <input value={mod.name} onChange={e => {
                                const m = [...(editShiftForm.modules || [])];
                                m[idx] = { ...m[idx], name: e.target.value };
                                setEditShiftForm({ ...editShiftForm, modules: m });
                             }} className="p-1 text-sm bg-transparent border-b dark:border-gray-700 dark:text-white" placeholder="Module Name" />
                             <input type="date" value={mod.plannedStart} onChange={e => {
                                const m = [...(editShiftForm.modules || [])];
                                m[idx] = { ...m[idx], plannedStart: e.target.value };
                                setEditShiftForm({ ...editShiftForm, modules: m });
                             }} className="p-1 text-xs bg-transparent border-b dark:border-gray-700 dark:text-white" />
                             <input type="date" value={mod.plannedEnd} onChange={e => {
                                const m = [...(editShiftForm.modules || [])];
                                m[idx] = { ...m[idx], plannedEnd: e.target.value };
                                setEditShiftForm({ ...editShiftForm, modules: m });
                             }} className="p-1 text-xs bg-transparent border-b dark:border-gray-700 dark:text-white" />
                          </div>
                       ))}
                       <button onClick={() => {
                          const m = [...(editShiftForm.modules || [])];
                          m.push({ id: `m${Date.now()}`, name: '', plannedStart: '', plannedEnd: '' });
                          setEditShiftForm({ ...editShiftForm, modules: m });
                       }} className="text-xs text-blue-500 hover:underline">+ Add Module</button>
                    </div>
                    <div className="flex justify-end gap-3 mt-4">
                      <button onClick={()=>setEditingShift(null)} className="px-4 py-2 text-gray-500 text-sm">Cancel</button>
                      <button onClick={saveShiftEdit} className="px-6 py-2 bg-green-500 text-white font-bold rounded flex items-center gap-2"><Save size={16}/> Save Changes</button>
                    </div>
                  </div>
                ) : (
                  <div className="flex justify-between items-start">
                    {/* SHIFT UI DISPLAY WITH ACTUALS INJECTED */}
                    <div>
                        <h3 className="font-bold dark:text-white text-lg">{shift.name}</h3>
                        <div className="flex items-center gap-4 mt-1 mb-3">
                          <p className="text-xs text-gray-500 font-mono">Planned: {shift.plannedStart} to {shift.plannedEnd}</p>
                          <p className="text-xs text-gray-500 font-mono bg-gray-100 dark:bg-gray-800 px-2 rounded border dark:border-gray-700">Planned Budget: ${shift.plannedBudget?.toLocaleString()}</p>
                        </div>
                        
                        {shift.actualStart && shift.actualEnd ? (
                           <div className="flex flex-wrap items-center gap-3">
                             <div className="flex items-center gap-2 bg-blue-50 dark:bg-blue-900/20 px-3 py-1.5 rounded border border-blue-200 dark:border-blue-800">
                               <span className="text-xs font-bold text-blue-700 dark:text-blue-400">Actual Spend:</span>
                               <span className="text-sm font-mono font-bold text-blue-800 dark:text-blue-300">
                                 ${calculateShiftActuals(shift, state.timeLogs, state.travelRequests).toLocaleString(undefined, {minimumFractionDigits: 2})}
                               </span>
                             </div>
                             <span className="text-xs text-gray-500 italic">
                               (Captured from actuals between {shift.actualStart} and {shift.actualEnd})
                             </span>
                           </div>
                        ) : (
                           <span className="text-[10px] text-amber-600 bg-amber-50 dark:bg-amber-900/20 px-2 py-1.5 rounded font-bold border border-amber-200 dark:border-amber-800 tracking-wide uppercase">
                             Awaiting Actual Dates to Calculate Spend
                           </span>
                        )}
                    </div>
                    <div className="flex gap-2">
                        <button onClick={()=>{setEditingShift(shift.id); setEditShiftForm(shift);}} className="text-blue-500 hover:bg-blue-50 dark:hover:bg-gray-800 p-2 rounded"><Edit2 size={16}/></button>
                        <button onClick={()=>handleDeleteShift(shift.id)} className="text-red-500 hover:bg-red-50 dark:hover:bg-gray-800 p-2 rounded"><Trash2 size={16}/></button>
                    </div>
                  </div>
                )}
              </div>
            ))}
        </div>
      )}

      {/* BUDGET TAB */}
      {activeTab === 'budget' && (
        <div className="bg-white dark:bg-ramp-surface p-6 rounded shadow border-t-4 border-ramp-gold">
          <div className="flex justify-between items-center mb-6">
            <h3 className="font-bold dark:text-white uppercase text-xs tracking-widest flex items-center gap-2">
              <DollarSign size={16} className="text-ramp-gold"/> {budgetFocus} Budget Analysis
            </h3>
          </div>
          
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
                <thead className="bg-gray-50 dark:bg-gray-800/50 text-gray-500 uppercase text-[10px] tracking-wider">
                <tr>
                    <th className="p-4">Staff Member</th>
                    {budgetFocus !== 'WFF' && <th className="p-4">AEDC Allocation</th>}
                    {budgetFocus !== 'AEDC' && <th className="p-4">WFF Allocation</th>}
                    {budgetFocus === 'PROGRAM' && <th className="p-4 bg-ramp-gold/5">Project Total</th>}
                    <th className="p-4">Actual Spend</th>
                    <th className="p-4">Variance</th>
                </tr>
                </thead>
                <tbody>
                {(state.employees as ExtendedEmployee[]).filter(e => e.status !== 'archived').map(emp => (
                    <tr key={emp.id} className="border-b dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                    <td className="p-4">
                        <div className="font-bold dark:text-white">{emp.firstName} {emp.lastName}</div>
                        <div className="text-[9px] text-gray-400 uppercase">{emp.functionalRole?.replace('_', ' ')}</div>
                    </td>
                    
                    {budgetFocus !== 'WFF' && (
                        <td className="p-4 dark:text-white font-mono">
                            ${(emp.aedc_allocation || 0).toLocaleString(undefined, {minimumFractionDigits: 2})}
                            <div className="text-[8px] text-gray-500 italic">18% Fringe Applied</div>
                        </td>
                    )}

                    {budgetFocus !== 'AEDC' && (
                        <td className="p-4 dark:text-white font-mono">
                            ${(emp.wff_allocation || 0).toLocaleString(undefined, {minimumFractionDigits: 2})}
                        </td>
                    )}

                    {budgetFocus === 'PROGRAM' && (
                        <td className="p-4 dark:text-white font-bold bg-ramp-gold/5">
                            ${((emp.aedc_allocation || 0) + (emp.wff_allocation || 0)).toLocaleString(undefined, {minimumFractionDigits: 2})}
                        </td>
                    )}

                    {/* Placeholder columns for Phase 3 logic */}
                    <td className="p-4 text-blue-500 font-bold">$0.00</td>
                    <td className="p-4 text-gray-400 font-mono italic text-[10px]">Pending Transaction Data...</td>
                    </tr>
                ))}
                </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CONFIG TAB */}
      {activeTab === 'config' && (
        <div className="bg-white dark:bg-ramp-surface p-6 rounded shadow">
           <h3 className="font-bold mb-4 dark:text-white flex items-center gap-2"><Settings size={20}/> Tooltip Configuration</h3>
           <div className="space-y-4">
             {Object.keys(tempTooltips).map(key => (
               <div key={key}>
                 <label className="text-[10px] font-bold text-gray-500 uppercase">{key}</label>
                 <input value={(tempTooltips as any)[key]} onChange={e => setTempTooltips({...tempTooltips, [key]: e.target.value})} className="w-full border p-2 rounded text-black" />
               </div>
             ))}
             <button onClick={async () => { await setDoc(doc(db, 'system', 'config'), { tooltips: tempTooltips }); alert("Saved to Cloud"); }} className="bg-black text-white px-6 py-2 rounded font-bold">Save Configuration</button>
           </div>
        </div>
      )}

      {/* CPA TAB */}
      {activeTab === 'cpa' && (
        <div className="bg-white dark:bg-ramp-surface p-6 rounded shadow text-center py-20 border-2 border-dashed border-gray-300">
           <Download className="w-16 h-16 text-ramp-gold mx-auto mb-4" />
           <h3 className="text-2xl font-bold dark:text-white mb-2">Master CPA Export</h3>
           <button onClick={generateCPAExport} className="bg-ramp-gold text-black font-bold px-8 py-3 rounded">Download CSV Report</button>
        </div>
      )}

      {/* SHIFT MODAL */}
      {showShiftModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="bg-white dark:bg-ramp-surface w-full max-w-2xl rounded-lg shadow-2xl overflow-hidden border dark:border-gray-800">
            <div className="bg-gray-50 dark:bg-black p-4 border-b dark:border-gray-800 flex justify-between items-center">
              <h3 className="font-bold dark:text-white">Create New Shift Milestone</h3>
              <button onClick={()=>setShowShiftModal(false)}><X className="text-gray-500" /></button>
            </div>
            <div className="p-6 space-y-6 max-h-[70vh] overflow-y-auto">
               <div className="grid grid-cols-2 gap-4">
                  <div className="col-span-2"><label className="text-[10px] font-bold text-gray-500 uppercase">Shift Name</label><input value={newShift.name} onChange={e=>setNewShift({...newShift, name: e.target.value})} className="w-full p-2 bg-gray-50 dark:bg-black border border-gray-300 dark:border-gray-700 rounded dark:text-white" /></div>
                  <div><label className="text-[10px] font-bold text-gray-500 uppercase">Start Date</label><input type="date" value={newShift.plannedStart} onChange={e=>setNewShift({...newShift, plannedStart: e.target.value})} className="w-full p-2 bg-gray-50 dark:bg-black border border-gray-300 dark:border-gray-700 rounded dark:text-white" /></div>
                  <div><label className="text-[10px] font-bold text-gray-500 uppercase">End Date</label><input type="date" value={newShift.plannedEnd} onChange={e=>setNewShift({...newShift, plannedEnd: e.target.value})} className="w-full p-2 bg-gray-50 dark:bg-black border border-gray-300 dark:border-gray-700 rounded dark:text-white" /></div>
                  <div><label className="text-[10px] font-bold text-gray-500 uppercase">Budget ($)</label><input type="number" value={newShift.plannedBudget} onChange={e=>setNewShift({...newShift, plannedBudget: parseFloat(e.target.value)})} className="w-full p-2 bg-gray-50 dark:bg-black border border-gray-300 dark:border-gray-700 rounded dark:text-white" /></div>
               </div>
               <div className="space-y-4">
                  <div className="flex justify-between items-center border-t dark:border-gray-800 pt-4"><h4 className="text-sm font-bold text-ramp-gold">Modules</h4><button onClick={addModuleToNewShift} className="text-xs bg-gray-100 dark:bg-gray-800 dark:text-white px-2 py-1 rounded">+ Add Module</button></div>
                  {newShift.modules?.map((mod, idx) => (
                    <div key={idx} className="grid grid-cols-3 gap-2 p-3 bg-gray-50 dark:bg-black rounded border dark:border-gray-800">
                      <input placeholder="Module Name" value={mod.name} onChange={e => { const m = [...newShift.modules!]; m[idx].name = e.target.value; setNewShift({...newShift, modules: m}); }} className="bg-transparent border-b dark:border-gray-700 text-sm dark:text-white outline-none" />
                      <input type="date" value={mod.plannedStart} onChange={e => { const m = [...newShift.modules!]; m[idx].plannedStart = e.target.value; setNewShift({...newShift, modules: m}); }} className="bg-transparent border-b dark:border-gray-700 text-xs dark:text-white outline-none" />
                      <input type="date" value={mod.plannedEnd} onChange={e => { const m = [...newShift.modules!]; m[idx].plannedEnd = e.target.value; setNewShift({...newShift, modules: m}); }} className="bg-transparent border-b dark:border-gray-700 text-xs dark:text-white outline-none" />
                    </div>
                  ))}
               </div>
            </div>
            <div className="p-4 bg-gray-50 dark:bg-black border-t dark:border-gray-800 flex justify-end gap-3">
              <button onClick={()=>setShowShiftModal(false)} className="px-4 py-2 text-sm font-bold text-gray-500">Cancel</button>
              <button onClick={handleCreateShift} className="px-6 py-2 bg-ramp-gold text-black font-bold rounded">Create Shift</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};