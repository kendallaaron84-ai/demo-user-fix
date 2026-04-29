import React, { useState } from 'react';
import { AppState, BudgetCategory } from '../types';
import { db, storage } from '../firebase';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { Upload, DollarSign, Calendar, Clock, AlertCircle, CheckCircle, XCircle, History, Plane } from 'lucide-react';
import { collection, addDoc, doc, updateDoc } from 'firebase/firestore';

interface FormsProps {
  state: AppState;
  currentUserEmail: string;
  submitTimeLog: (log: any) => void;
  submitTravel: (req: any) => void;
}

export const Forms: React.FC<FormsProps> = ({ state, currentUserEmail }) => {
  const [activeForm, setActiveForm] = useState<'time' | 'travel'>('time');
  const [submitting, setSubmitting] = useState(false);
  
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [editingTravelId, setEditingTravelId] = useState<string | null>(null); // <-- ADD THIS LINE
  const [rejectionNote, setRejectionNote] = useState<string | null>(null);

  // UI Feedback States
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // SHARED STATE
  const [sharedDate, setSharedDate] = useState('');
  const [fundSource, setFundSource] = useState<'AEDC' | 'WFF' | ''>('');

  // Time Form State
  const [hours, setHours] = useState('');
  const [journal, setJournal] = useState('');
  
  // Expense Toggles
  const [hasEquipment, setHasEquipment] = useState(false);
  const [equipCost, setEquipCost] = useState('');
  const [hasSupplies, setHasSupplies] = useState(false); 
  const [suppliesCost, setSuppliesCost] = useState('');
  const [hasMarketing, setHasMarketing] = useState(false);
  const [marketingCost, setMarketingCost] = useState('');
  const [marketingFile, setMarketingFile] = useState<File | null>(null);

  // Travel Form State
  const [miles, setMiles] = useState('');
  const [lodging, setLodging] = useState('');
  const [travelFile, setTravelFile] = useState<File | null>(null);

  // File States
  const [equipFile, setEquipFile] = useState<File | null>(null);
  const [suppliesFile, setSuppliesFile] = useState<File | null>(null);
  // Get Current Employee Info
  const employee = state.employees.find(e => e.email === currentUserEmail);
  const isAdmin = employee?.role === 'MASTER_ADMIN' || employee?.role === 'ADMIN';
  const isCoach = employee?.functionalRole === 'COACH';
  const showFundingSource = isAdmin || !isCoach;
  const isMarkHillTeam = employee?.managerId === 'e6' || employee?.id === 'e6';
  const isMarketing = employee?.functionalRole === 'MARKETING';

  let finalCategory: BudgetCategory = 'Personnel'; 
  if (isCoach) {
    finalCategory = 'Contractual'; 
  }

  // Use the booleans we just defined above
  if (isCoach) {
    finalCategory = 'Contractual'; // Logic: Coaches are billed as Contractual
  } else if (isMarketing) {
    finalCategory = 'Marketing';   // Logic: Marketing hits the AEDC budget cap
  }

  const handleEdit = (log: any) => {
    // 1. Fill the form with the rejected time log data
    setSharedDate(log.weekEnding);
    setFundSource(log.fundingSource || '');
    
    // 2. Lock in the editing state
    setEditingLogId(log.id);
    setRejectionNote(log.rejectionReason);

    // 3. Switch the tab to the Time form
    setActiveForm('time'); 
    
    // 4. Smooth scroll to top
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleEditTravel = (t: any) => {
    // 1. Fill the form with the rejected travel data
    setSharedDate(t.weekEnding);
    setFundSource(t.fundingSource || '');
    setMiles(t.distanceMiles?.toString() || '');
    setLodging(t.lodgingCost?.toString() || '');
    
    // 2. Lock in the editing state
    setEditingTravelId(t.id);
    setRejectionNote(t.rejectionReason);

    // 3. Switch the tab
    setActiveForm('travel'); 
    
    // 4. Smooth scroll to top
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // HELPER: Upload File
  const handleUpload = async (file: File, path: string) => {
    if (!file) return null;
    const storageRef = ref(storage, `${path}/${Date.now()}_${file.name}`);
    await uploadBytes(storageRef, file);
    return await getDownloadURL(storageRef);
  };

  const clearMessages = () => {
    setSuccessMsg(null);
    setErrorMsg(null);
  };

  // --- SUBMIT TIME LOG ---
  const handleTimeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employee) {
    console.error("Profile Lookup Failed for:", currentUserEmail);
    alert(`User profile not found for ${currentUserEmail}. Please ensure you have run the Database Seeder or added your profile to Firestore.`);
    return;
  }
    if (submitting) return;
    clearMessages();

    if (!employee) {
      setErrorMsg(`User profile not found for ${currentUserEmail}.`);
      return;
    }

    setSubmitting(true);

    try {
      const [equipUrl, suppliesUrl] = await Promise.all([
        equipFile ? handleUpload(equipFile, 'receipts/equipment') : Promise.resolve(null),
        suppliesFile ? handleUpload(suppliesFile, 'receipts/supplies') : Promise.resolve(null)
      ]);

      const budgetRate = (employee.plannedProgramBudget && employee.fteOperationalHours) 
        ? (employee.plannedProgramBudget / employee.fteOperationalHours) : 0;
      
      const rate = employee.wage > 0 ? employee.wage : budgetRate;
      const hoursNum = parseFloat(hours);
      const calculatedTotalCost = hoursNum * rate;

      const logData = {
        employeeId: employee.id, 
        fundingSource: fundSource, // NEW
        budgetCategory: finalCategory, // Ensure time is also categorized
        fundSource: fundSource,
        marketingCost: hasMarketing ? parseFloat(marketingCost) : 0, // NEW
        employeeName: `${employee.firstName} ${employee.lastName}`,
        weekEnding: sharedDate, 
        actualHours: hoursNum,
        billableHours: hoursNum,
        hourlyRate: rate,
        totalCost: calculatedTotalCost,
        journalEntry: journal,
        equipmentCost: hasEquipment ? parseFloat(equipCost) : 0,
        equipmentReceiptUrl: equipUrl,
        suppliesCost: hasSupplies ? parseFloat(suppliesCost) : 0,
        suppliesReceiptUrl: suppliesUrl,
        status: isMarkHillTeam ? 'Pending Manager' : 'Pending',
        updatedAt: new Date().toISOString() // Tracking the resubmission time
      };

      if (editingLogId) {
        // UPDATE EXISTING LOG
        const logRef = doc(db, 'timeLogs', editingLogId);
        await updateDoc(logRef, { ...logData, rejectionReason: null }); // Clear the old reason
        setSuccessMsg("Entry updated and resubmitted successfully!");
      } else {
        // CREATE NEW LOG
        await addDoc(collection(db, 'timeLogs'), { ...logData, createdAt: new Date().toISOString() });
        setSuccessMsg(`Logged successfully! ($${calculatedTotalCost.toFixed(2)})`);
      }

      // RESET EVERYTHING
      setEditingLogId(null);
      setRejectionNote(null);
      setHours('');
      setJournal('');
      setEquipCost('');
      setSuppliesCost('');
    } catch (err: any) {
    console.error("Error submitting time log:", err);
    setErrorMsg(err.message || "Failed to submit time log. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  // --- SUBMIT TRAVEL REQUEST (FIXED) ---
  const handleTravelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearMessages();

    if (!employee) return setErrorMsg(`User profile not found.`);
    if (!sharedDate) return setErrorMsg("Please select a Travel Date.");

    setSubmitting(true);

    try {
      // 1. FIXED: Calculate Totals BEFORE creating object
      const mileageCost = parseFloat(miles || '0') * 0.67;
      const lodgingCost = parseFloat(lodging || '0');
      const total = mileageCost + lodgingCost;

      const attachmentUrl = travelFile ? await handleUpload(travelFile, 'receipts/travel') : null;
      const status = isMarkHillTeam ? 'Pending Manager' : 'Pending';

      const newTravel = {
        employeeId: employee.id,
        fundingSource: fundSource,
        budgetCategory: finalCategory, // Ensure travel is also categorized
        employeeName: `${employee.firstName} ${employee.lastName}`,
        weekEnding: sharedDate,
        distanceMiles: parseFloat(miles || '0'),
        lodgingCost,
        totalReimbursement: total, // Now properly defined
        status,
        attachmentUrl,
        createdAt: new Date().toISOString()
      };

      if (editingTravelId) {
        // If fixing a rejection, UPDATE the existing document
        await updateDoc(doc(db, 'travelRequests', editingTravelId), {
          ...newTravel,
          status: 'Pending', // Resets the status so it goes back to the admin for approval
          rejectionReason: null // Clears out the old rejection note
        });
        setSuccessMsg(`Travel Request updated and resubmitted!`);
        setEditingTravelId(null); // Clears the edit mode
      } else {
        // If it's a normal new request, CREATE a new document
        await addDoc(collection(db, 'travelRequests'), newTravel);
        setSuccessMsg(`Travel Request for $${total.toFixed(2)} Submitted!`);
      }

      // RESET EVERYTHING
      setEditingTravelId(null);
      setRejectionNote(null);
      setMiles('');
      setLodging('');
      setTravelFile(null);

    } catch (err) {
      console.error(err);
      setErrorMsg("Error submitting travel request.");
    } finally {
      setSubmitting(false);
    }
  };

  // --- AUDIT TRAIL DATA ---
  const myTimeLogs = state.timeLogs.filter(l => l.employeeId === employee?.id).slice(0, 5);
  const myTravels = state.travelRequests.filter(t => t.employeeId === employee?.id).slice(0, 5);

  return (
    <div className="space-y-8">
      <div className="max-w-2xl mx-auto bg-white dark:bg-ramp-surface p-8 rounded-lg shadow-lg border border-gray-200 dark:border-gray-800 relative">
        
        {/* MESSAGES */}
        {successMsg && (
          <div className="mb-6 p-4 bg-green-50 dark:bg-green-900/20 border border-green-200 rounded flex items-center gap-3 animate-fade-in">
            <CheckCircle className="text-green-600" size={20} />
            <span className="font-bold text-green-800 dark:text-green-200">{successMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="mb-6 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 rounded flex items-center gap-3 animate-fade-in">
            <XCircle className="text-red-600" size={20} />
            <span className="font-bold text-red-800 dark:text-red-200">{errorMsg}</span>
          </div>
        )}

        {/* DATE & FUNDING HEADER */}
        <div className="mb-6 bg-slate-50 dark:bg-slate-900/50 p-4 rounded-lg border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center gap-6">
            
            {/* 1. THE DATE INPUT (Keep your existing code here) */}
            <div className="flex-1">
                <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                  Week Ending / Travel Date
                </label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-3 text-slate-400 w-4 h-4" />
                  <input 
                      type="date" 
                      required 
                      value={sharedDate} 
                      onChange={e => setSharedDate(e.target.value)} 
                      className="w-full pl-10 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded p-2 text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-ramp-gold outline-none" 
                  />
                </div>
            </div>

            {/* 2. NEW: THE FUNDING SOURCE RADIO BUTTONS */}
            <div className="flex-1">
                <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                  Funding Source
                </label>
                <div className="flex gap-6 p-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded h-[38px] items-center px-4">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input required type="radio" name="sharedFundSource" value="AEDC" checked={fundSource === 'AEDC'} onChange={e=>setFundSource(e.target.value as 'AEDC' | 'WFF')} className="w-4 h-4 accent-ramp-gold" />
                    <span className="text-sm font-bold text-slate-900 dark:text-white">AEDC</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input required type="radio" name="sharedFundSource" value="WFF" checked={fundSource === 'WFF'} onChange={e=>setFundSource(e.target.value as 'AEDC' | 'WFF')} className="w-4 h-4 accent-blue-500" />
                    <span className="text-sm font-bold text-slate-900 dark:text-white">WFF</span>
                  </label>
                </div>
            </div>

        </div>

        {/* TABS */}
        <div className="flex space-x-4 mb-8 border-b border-gray-200 dark:border-gray-700 pb-4">
          <button onClick={() => { setActiveForm('time'); clearMessages(); }} className={`pb-2 text-sm font-bold uppercase ${activeForm === 'time' ? 'border-b-2 border-ramp-gold text-ramp-gold' : 'text-gray-500'}`}>Time & Expenses</button>
          <button onClick={() => { setActiveForm('travel'); clearMessages(); }} className={`pb-2 text-sm font-bold uppercase ${activeForm === 'travel' ? 'border-b-2 border-ramp-gold text-ramp-gold' : 'text-gray-500'}`}>Travel Request</button>
        </div>

        {/* TIME FORM */}
        {activeForm === 'time' ? (
          <form onSubmit={handleTimeSubmit} className="space-y-6">
             <div className="relative">
                <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Hours Worked</label>
                <Clock className="absolute left-3 top-8 text-gray-400 w-4 h-4" />
                <input type="number" step="0.5" required value={hours} onChange={e => setHours(e.target.value)} className="w-full pl-10 bg-gray-50 dark:bg-black border border-gray-300 dark:border-gray-700 rounded p-2 text-sm dark:text-white" placeholder="0.0" />
             </div>

             <div className="flex-1">
              <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">
                Budget Category
              </label>
              <div className="flex items-center h-[38px] px-3 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded shadow-sm">
                 <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-tight ${
                    finalCategory === 'Contractual' ? 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300' :
                    'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
                  }`}>
                    {finalCategory}
                  </span>
              </div>
            </div>

            <textarea required value={journal} onChange={e => setJournal(e.target.value)} className="w-full h-24 bg-gray-50 dark:bg-black border border-gray-300 dark:border-gray-700 rounded p-2 text-sm dark:text-white outline-none" placeholder="Journal Entry..." />

            <div className="space-y-4 pt-4 border-t border-gray-200 dark:border-gray-800">
               <label className="flex items-center space-x-2"><input type="checkbox" checked={hasEquipment} onChange={e => setHasEquipment(e.target.checked)} className="text-ramp-gold" /><span className="text-sm font-bold dark:text-white">Equipment Expense?</span></label>
               {hasEquipment && (
                 <div className="flex gap-4 pl-6">
                    <input type="number" value={equipCost} onChange={e => setEquipCost(e.target.value)} className="flex-1 bg-white dark:bg-black border border-gray-300 dark:border-gray-700 rounded p-2 text-gray-900 dark:text-white text-sm outline-none" placeholder="$ Amount" />
                    <input type="file" required onChange={e => setEquipFile(e.target.files?.[0] || null)} className="flex-1 text-xs text-gray-500" />
                 </div>
               )}

               <label className="flex items-center space-x-2"><input type="checkbox" checked={hasSupplies} onChange={e => setHasSupplies(e.target.checked)} className="text-ramp-gold" /><span className="text-sm font-bold dark:text-white">Supplies Expense?</span></label>
               {hasSupplies && (
                 <div className="flex gap-4 pl-6">
                    <input type="number" value={suppliesCost} onChange={e => setSuppliesCost(e.target.value)} className="flex-1 bg-white dark:bg-black border border-gray-300 dark:border-gray-700 rounded p-2 text-gray-900 dark:text-white text-sm outline-none" placeholder="$ Amount" />
                    <input type="file" required onChange={e => setSuppliesFile(e.target.files?.[0] || null)} className="flex-1 text-xs text-gray-500" />
                 </div>
               )}

               {/* NEW CONDITIONAL MARKETING EXPENSE */}
               {(employee as any)?.functionalRole === 'PROGRAM_DIRECTOR' && fundSource === 'AEDC' && (
                 <>
                   <label className="flex items-center space-x-2"><input type="checkbox" checked={hasMarketing} onChange={e => setHasMarketing(e.target.checked)} className="text-ramp-gold" /><span className="text-sm font-bold dark:text-white">Marketing Expense?</span></label>
                   {hasMarketing && (
                     <div className="flex gap-4 pl-6">
                        <input type="number" value={marketingCost} onChange={e => setMarketingCost(e.target.value)} className="flex-1 bg-white dark:bg-black border border-gray-300 dark:border-gray-700 rounded p-2 text-gray-900 dark:text-white text-sm outline-none" placeholder="$ Amount" />
                        <input type="file" required onChange={e => setMarketingFile(e.target.files?.[0] || null)} className="flex-1 text-xs text-gray-500" />
                     </div>
                   )}
                 </>
               )}
            </div>

             <button disabled={submitting} className="w-full bg-ramp-gold hover:bg-yellow-500 text-black font-bold py-3 rounded uppercase tracking-widest text-sm shadow-lg">
                {submitting ? 'Submitting...' : 'Submit Log'}
             </button>
          </form>
        ) : (
          /* TRAVEL FORM */
          <form onSubmit={handleTravelSubmit} className="space-y-6">
             <div className="grid grid-cols-2 gap-4">
                <div>
                   <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Total Miles</label>
                   <input type="number" value={miles} onChange={e => setMiles(e.target.value)} className="w-full bg-gray-50 dark:bg-black border border-gray-300 dark:border-gray-700 rounded p-2 text-sm dark:text-white" placeholder="0" />
                   <p className="text-[10px] text-gray-500 mt-1">Reimbursed at $0.67/mile</p>
                </div>
                <div className="relative">
                   <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Lodging ($)</label>
                   <DollarSign className="absolute left-3 top-8 text-gray-400 w-4 h-4" />
                   <input type="number" value={lodging} onChange={e => setLodging(e.target.value)} className="w-full pl-10 bg-gray-50 dark:bg-black border border-gray-300 dark:border-gray-700 rounded p-2 text-sm dark:text-white" placeholder="0.00" />
                </div>
             </div>

             <div className="p-4 bg-gray-50 dark:bg-black border border-gray-200 dark:border-gray-800 rounded">
                <div className="flex justify-between items-center mb-2">
                   <span className="text-sm font-bold text-gray-500">Total Reimbursement</span>
                   <span className="text-xl font-bold text-ramp-gold">
                      ${((parseFloat(miles||'0') * 0.67) + parseFloat(lodging||'0')).toFixed(2)}
                   </span>
                </div>
                <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Upload Receipt (Required)</label>
                <input type="file" required onChange={e => setTravelFile(e.target.files?.[0] || null)} className="w-full text-xs text-gray-500" />
             </div>
            
             <button disabled={submitting} className="w-full bg-ramp-gold hover:bg-yellow-500 text-black font-bold py-3 rounded uppercase tracking-widest text-sm shadow-lg">
                {submitting ? 'Submitting...' : 'Submit Travel Request'}
             </button>
          </form>
        )}
      </div>

{/* --- AUDIT TRAIL / RECENT ACTIVITY --- */}
      <div className="max-w-2xl mx-auto space-y-4">
        <h3 className="font-bold text-gray-500 uppercase text-xs tracking-widest flex items-center gap-2">
          <History size={14}/> Recent Activity (Audit Trail)
        </h3>
        
        {myTimeLogs.length === 0 && myTravels.length === 0 && (
          <p className="text-sm text-gray-400 italic">No history found.</p>
        )}

        {/* TIME LOGS HISTORY */}
        {myTimeLogs.map(log => (
          <div key={log.id} className={`p-4 rounded border-l-4 shadow-sm flex flex-col gap-3 ${
            log.status === 'Rejected' ? 'bg-red-50 dark:bg-red-900/10 border-red-500' : 'bg-white dark:bg-ramp-surface border-ramp-gold'
          }`}>
            <div className="flex justify-between items-center">
              <div>
                <p className="font-bold text-sm dark:text-white text-slate-900">Time Log: {log.actualHours} hrs</p>
                <p className="text-xs text-slate-500">{log.weekEnding} • {log.budgetCategory || 'Personnel'}</p>
              </div>
              <span className={`text-[10px] px-2 py-1 rounded font-bold uppercase ${
                log.status === 'Approved' ? 'bg-green-100 text-green-700' : 
                log.status === 'Rejected' ? 'bg-red-100 text-red-700' : 
                'bg-yellow-100 text-yellow-700'
              }`}>
                {log.status}
              </span>
            </div>

            {log.status === 'Rejected' && (
              <div className="p-3 bg-white/50 dark:bg-black/20 rounded border border-red-100 dark:border-red-900/50">
                <div className="flex items-start gap-2">
                  <AlertCircle size={14} className="text-red-600 mt-0.5" />
                  <div className="flex-1">
                    <p className="text-[10px] font-bold text-red-600 uppercase tracking-wider">Reason for Rejection:</p>
                    <p className="text-xs text-slate-700 dark:text-slate-300 italic mb-2">"{log.rejectionReason}"</p>
                    <button 
                      type="button"
                      onClick={() => handleEdit(log)}
                      className="text-xs font-bold text-blue-600 dark:text-blue-400 underline hover:text-blue-700 flex items-center gap-1"
                    >
                      Fix & Resubmit Entry
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        ))}

        {/* TRAVEL HISTORY */}
        {myTravels.map(t => (
          <div key={t.id} className={`p-4 rounded border-l-4 shadow-sm flex flex-col gap-3 ${
            t.status === 'Rejected' ? 'bg-red-50 dark:bg-red-900/10 border-red-500' : 'bg-white dark:bg-ramp-surface border-blue-500'
          }`}>
            <div className="flex justify-between items-center">
              <div>
                <p className="font-bold text-sm dark:text-white flex items-center gap-2 text-slate-900">
                  <Plane size={14}/> Travel: ${t.totalReimbursement.toFixed(2)}
                </p>
                <p className="text-xs text-slate-500">{t.weekEnding}</p>
              </div>
              <span className={`text-[10px] px-2 py-1 rounded font-bold uppercase ${
                t.status === 'Approved' ? 'bg-green-100 text-green-700' : 
                t.status === 'Rejected' ? 'bg-red-100 text-red-700' : 
                'bg-yellow-100 text-yellow-700'
              }`}>
                {t.status}
              </span>
            </div>

            {t.status === 'Rejected' && (
              <div className="p-3 bg-white/50 dark:bg-black/20 rounded border border-red-100 dark:border-red-900/50">
                <div className="flex items-start gap-2">
                  <AlertCircle size={14} className="text-red-600 mt-0.5" />
                  <div className="flex-1">
                    <p className="text-[10px] font-bold text-red-600 uppercase tracking-wider">Reason for Rejection:</p>
                    <p className="text-xs text-slate-700 dark:text-slate-300 italic mb-2">"{t.rejectionReason}"</p>
                    <button 
                      type="button"
                      onClick={() => handleEditTravel(t)}
                      className="text-xs font-bold text-blue-600 dark:text-blue-400 underline hover:text-blue-700 flex items-center gap-1"
                    >
                      Fix & Resubmit Travel
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};