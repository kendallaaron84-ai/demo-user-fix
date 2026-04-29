export type UserRole = 'MASTER_ADMIN' | 'ADMIN' | 'EMPLOYEE' | 'MANAGER' | 'INDUSTRY_PARTNER' | 'CONTRACTOR';
export type BudgetCategory = 'Personnel' | 'Fringe' | 'Travel' | 'Equipment' | 'Supplies' | 'Contractual' | 'Marketing' | 'Other';
export type FunctionalRole = 
  | 'PROGRAM_DIRECTOR' 
  | 'PROGRAM_COORDINATOR' 
  | 'PROGRAM_ASSISTANT' 
  | 'PROGRAM_ADMINISTRATOR' 
  | 'MARKETING' 
  | 'CPA_FINANCIAL' 
  | 'COACHING_MANAGER' 
  | 'COACH';
export type FundSource = 'WFF' | 'AEDC'; // New Type for segregation

export interface ShiftModule {
  id: string;
  name: string;
  plannedStart: string;
  plannedEnd: string;
  actualStart?: string;
  actualEnd?: string;
}

export interface Shift {
  id: number;
  name: string;
  description: string;
  plannedStart: string;
  plannedEnd: string;
  plannedBudget: number;
  actualStart: string;
  actualEnd: string;
  actualBudget: number;
  expectedHours: number;
  modules?: ShiftModule[]; 
}

export interface Employee {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: UserRole;
  functionalRole?: 'PROGRAM_DIRECTOR' | 'MARKETING' | 'CPA_FINANCIAL' | 'PROGRAM_ADMINISTRATOR' | 'COACHING_MANAGER' | 'COACH' | 'PROGRAM_ASSISTANT';
  wage: number;
  cohortId: string; 
  companyName?: string; 
  managerId?: string; 
  budgetCategory: BudgetCategory; 
  plannedProgramBudget: number; 
  fteOperationalHours: number;
  isArchived: boolean; // Story 4.2: Archive Logic  
}

export interface TimeLog {
  id: string;
  employeeId: string;
  cohortId: string; 
  budgetCategory?: BudgetCategory; 
  weekEnding: string; 
  billableHours: number;
  actualHours: number;
  status: 'Pending' | 'Pending Manager' | 'Approved' | 'Rejected'; 
  journalEntry?: string; 
  equipmentCost?: number;
  equipmentReceiptUrl?: string;
  suppliesCost?: number;
  suppliesReceiptUrl?: string;
    // FIXED: Added this field so Dashboard can read the calculated cost
  totalCost?: number; 
  fundSource?: FundSource; // Story 1.1 & 1.2
  accountNumber?: string; // System Requirement: Unique identifier
  rejectionReason?: string; // Story 3.2: Rejection Journal Entries
}

export interface TravelRequest {
  id: string;
  employeeId: string;
  weekEnding: string; 
  lodgingCost: number;
  distanceMiles: number;
  totalReimbursement: number; 
  status: 'Pending' | 'Pending Manager' | 'Approved' | 'Rejected';
  attachmentName?: string;
  attachmentUrl?: string;
  fundSource?: FundSource;
  accountNumber?: string;
  rejectionReason?: string; 
}

export interface Cohort { 
  id: string;
  name: string;
  startDate: string; 
  endDate: string;   
  status: 'ACTIVE' | 'ARCHIVED' | 'UPCOMING';
  totalHoursBudget?: number; 
  budgetCap?: number; 
  cvLabel?: string;   
}

export interface BibleVerse {
  text: string;
  reference: string;
}

export interface AppState {
  shifts: Shift[];
  employees: Employee[];
  timeLogs: TimeLog[];
  travelRequests: TravelRequest[];
  cohorts: Cohort[];
  tooltips: { [key: string]: string };
}