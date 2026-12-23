import { createBrowserRouter, Navigate } from 'react-router-dom'
import { AuthLayout } from '@/layouts/AuthLayout'
import { DashboardLayout } from '@/layouts/DashboardLayout'
import { ProtectedRoute } from './ProtectedRoute'
import { RoleGuard } from './RoleGuard'
import { PermissionGuard } from './PermissionGuard'
import { lazy, Suspense } from 'react'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'

// Lazy-load all pages
const LoginPage                = lazy(() => import('@/pages/auth/LoginPage'))
const ForgotPasswordPage       = lazy(() => import('@/pages/auth/ForgotPasswordPage'))
const ResetPasswordPage        = lazy(() => import('@/pages/auth/ResetPasswordPage'))
const DashboardPage            = lazy(() => import('@/pages/dashboard/DashboardPage'))
const MembersListPage          = lazy(() => import('@/pages/members/MembersListPage'))
const MemberDetailPage         = lazy(() => import('@/pages/members/MemberDetailPage'))
const AddMemberPage            = lazy(() => import('@/pages/members/AddMemberPage'))
const PlansPage                = lazy(() => import('@/pages/plans/PlansPage'))
const SubscriptionsListPage    = lazy(() => import('@/pages/subscriptions/SubscriptionsListPage'))
const SubscriptionDetailPage   = lazy(() => import('@/pages/subscriptions/SubscriptionDetailPage'))
const PaymentsListPage         = lazy(() => import('@/pages/payments/PaymentsListPage'))
const ClassesListPage          = lazy(() => import('@/pages/classes/ClassesListPage'))
const ClassDetailPage          = lazy(() => import('@/pages/classes/ClassDetailPage'))
const CreateClassPage          = lazy(() => import('@/pages/classes/CreateClassPage'))
const ExpensesListPage         = lazy(() => import('@/pages/expenses/ExpensesListPage'))
const BookingsListPage         = lazy(() => import('@/pages/bookings/BookingsListPage'))
const TrainersListPage         = lazy(() => import('@/pages/trainers/TrainersListPage'))
const TrainerDetailPage        = lazy(() => import('@/pages/trainers/TrainerDetailPage'))
const TrainerEditPage          = lazy(() => import('@/pages/trainers/TrainerEditPage'))
const AttendancePage           = lazy(() => import('@/pages/attendance/AttendancePage'))
const PromoCodesPage           = lazy(() => import('@/pages/promo-codes/PromoCodesPage'))
const FacilitiesPage           = lazy(() => import('@/pages/facilities/FacilitiesPage'))
const ReportsPage              = lazy(() => import('@/pages/reports/ReportsPage'))
const RevenueReportPage        = lazy(() => import('@/pages/reports/RevenueReportPage'))
const AttendanceReportPage     = lazy(() => import('@/pages/reports/AttendanceReportPage'))
const MembersReportPage        = lazy(() => import('@/pages/reports/MembersReportPage'))
const MonthlyReportPage        = lazy(() => import('@/pages/reports/MonthlyReportPage'))
const GSTReportPage            = lazy(() => import('@/pages/reports/GSTReportPage'))
const PackagesReportPage       = lazy(() => import('@/pages/reports/PackagesReportPage'))
const ClassesReportPage        = lazy(() => import('@/pages/reports/ClassesReportPage'))
const MembershipsReportPage    = lazy(() => import('@/pages/reports/MembershipsReportPage'))
const PTReportPage             = lazy(() => import('@/pages/reports/PTReportPage'))
const TrainerReportPage              = lazy(() => import('@/pages/reports/TrainerReportPage'))
const StaffAttendanceReportPage      = lazy(() => import('@/pages/reports/StaffAttendanceReportPage'))
const StaffAttendanceDetailPage      = lazy(() => import('@/pages/reports/StaffAttendanceDetailPage'))
const EnquiriesPage            = lazy(() => import('@/pages/enquiries/EnquiriesPage'))
const NotificationsPage        = lazy(() => import('@/pages/notifications/NotificationsPage'))
const AuditLogsPage            = lazy(() => import('@/pages/audit-logs/AuditLogsPage'))
const SettingsPage             = lazy(() => import('@/pages/settings/SettingsPage'))
const DietTemplatesPage        = lazy(() => import('@/pages/diet-templates/DietTemplatesPage'))
const TrainingTemplatesPage    = lazy(() => import('@/pages/training-templates/TrainingTemplatesPage'))
const DayPassesPage            = lazy(() => import('@/pages/day-passes/DayPassesPage'))
const DayPassDetailPage        = lazy(() => import('@/pages/day-passes/DayPassDetailPage'))
const FoodsPage                = lazy(() => import('@/pages/foods/FoodsPage'))
const InvoicesPage             = lazy(() => import('@/pages/billing/InvoicesPage'))
const InvoiceFormPage          = lazy(() => import('@/pages/billing/InvoiceFormPage'))
const ReceiptsPage             = lazy(() => import('@/pages/billing/ReceiptsPage'))
const CreditNotesPage          = lazy(() => import('@/pages/billing/CreditNotesPage'))
const TaxSettingsPage          = lazy(() => import('@/pages/billing/TaxSettingsPage'))
const MembershipTransferPage   = lazy(() => import('@/pages/memberships/MembershipTransferPage'))
const MembershipRenewalPage    = lazy(() => import('@/pages/memberships/MembershipRenewalPage'))
const MembershipUpgradePage    = lazy(() => import('@/pages/memberships/MembershipUpgradePage'))
const PTPackagesPage           = lazy(() => import('@/pages/pt/PTPackagesPage'))
const PTSessionsPage           = lazy(() => import('@/pages/pt/PTSessionsPage'))
const ExerciseLibraryPage      = lazy(() => import('@/pages/coaching/ExerciseLibraryPage'))
const WorkoutAssignmentsPage   = lazy(() => import('@/pages/coaching/WorkoutAssignmentsPage'))
const DietAssignmentsPage      = lazy(() => import('@/pages/coaching/DietAssignmentsPage'))
const WorkoutLogsPage          = lazy(() => import('@/pages/coaching/WorkoutLogsPage'))
const TrainerFeedbackPage      = lazy(() => import('@/pages/coaching/TrainerFeedbackPage'))
const BodyMeasurementsPage     = lazy(() => import('@/pages/retention/BodyMeasurementsPage'))
const ProgressPhotosPage       = lazy(() => import('@/pages/retention/ProgressPhotosPage'))
const RetentionWorkspacePage   = lazy(() => import('@/pages/retention/RetentionWorkspacePage'))
const TrialVisitsPage          = lazy(() => import('@/pages/crm/TrialVisitsPage'))
const WaiversPage              = lazy(() => import('@/pages/waivers/WaiversPage'))
const LoyaltyPage              = lazy(() => import('@/pages/loyalty/LoyaltyPage'))
const POSPage                  = lazy(() => import('@/pages/pos/POSPage'))
const CommissionsPage          = lazy(() => import('@/pages/commissions/CommissionsPage'))
const BranchesPage             = lazy(() => import('@/pages/branches/BranchesPage'))
const LockersPage              = lazy(() => import('@/pages/lockers/LockersPage'))
const NotFoundPage             = lazy(() => import('@/pages/errors/NotFoundPage'))
const ForbiddenPage            = lazy(() => import('@/pages/errors/ForbiddenPage'))

// Form pages (full-page create/edit routes)
const BookingFormPage          = lazy(() => import('@/pages/bookings/BookingFormPage'))
const DayPassFormPage          = lazy(() => import('@/pages/day-passes/DayPassFormPage'))
const PlanFormPage             = lazy(() => import('@/pages/plans/PlanFormPage'))
const SubscriptionFormPage     = lazy(() => import('@/pages/subscriptions/SubscriptionFormPage'))
const EnquiryFormPage          = lazy(() => import('@/pages/enquiries/EnquiryFormPage'))
const PromoCodeFormPage        = lazy(() => import('@/pages/promo-codes/PromoCodeFormPage'))
const ExpenseFormPage          = lazy(() => import('@/pages/expenses/ExpenseFormPage'))
const ExerciseFormPage         = lazy(() => import('@/pages/coaching/ExerciseFormPage'))
const WorkoutAssignmentFormPage = lazy(() => import('@/pages/coaching/WorkoutAssignmentFormPage'))
const DietAssignmentFormPage   = lazy(() => import('@/pages/coaching/DietAssignmentFormPage'))
const WorkoutLogFormPage       = lazy(() => import('@/pages/coaching/WorkoutLogFormPage'))
const TrainerFeedbackFormPage  = lazy(() => import('@/pages/coaching/TrainerFeedbackFormPage'))
const BodyMeasurementFormPage  = lazy(() => import('@/pages/retention/BodyMeasurementFormPage'))
const ProgressPhotoFormPage    = lazy(() => import('@/pages/retention/ProgressPhotoFormPage'))
const RetentionRiskFormPage    = lazy(() => import('@/pages/retention/RetentionRiskFormPage'))
const PTPackageFormPage        = lazy(() => import('@/pages/pt/PTPackageFormPage'))
const PTEnrollPage             = lazy(() => import('@/pages/pt/PTEnrollPage'))
const TrialVisitFormPage       = lazy(() => import('@/pages/crm/TrialVisitFormPage'))
const WaiverFormPage           = lazy(() => import('@/pages/waivers/WaiverFormPage'))
const CommissionRuleFormPage   = lazy(() => import('@/pages/commissions/CommissionRuleFormPage'))
const BranchFormPage           = lazy(() => import('@/pages/branches/BranchFormPage'))
const FoodFormPage             = lazy(() => import('@/pages/foods/FoodFormPage'))
const DietTemplateFormPage     = lazy(() => import('@/pages/diet-templates/DietTemplateFormPage'))
const TrainingTemplateFormPage = lazy(() => import('@/pages/training-templates/TrainingTemplateFormPage'))
const StaffListPage            = lazy(() => import('@/pages/staff/StaffListPage'))
const StaffFormPage            = lazy(() => import('@/pages/staff/StaffFormPage'))
const StaffAttendancePage      = lazy(() => import('@/pages/staff/StaffAttendancePage'))
const StaffPayrollPage         = lazy(() => import('@/pages/staff/StaffPayrollPage'))
// TrainerNewPage removed — trainers are created via StaffFormPage with role=trainer
const InventoryPage                  = lazy(() => import('@/pages/inventory/InventoryPage'))
const WorkoutAssignmentsOldPage      = lazy(() => import('@/pages/coaching/WorkoutAssignmentsOldPage'))
const VendorsPage              = lazy(() => import('@/pages/purchases/VendorsPage'))
const DirectPurchasePage       = lazy(() => import('@/pages/purchases/DirectPurchasePage'))
const PurchaseFormPage         = lazy(() => import('@/pages/purchases/PurchaseFormPage'))
const MaintenancePage          = lazy(() => import('@/pages/purchases/MaintenancePage'))
const EntitlementsPage         = lazy(() => import('@/pages/superadmin/EntitlementsPage'))
const UserManagementPage       = lazy(() => import('@/pages/superadmin/UserManagementPage'))
const AttendanceDashboardPage  = lazy(() => import('@/pages/analytics/AttendanceDashboardPage'))
const RevenueDashboardPage     = lazy(() => import('@/pages/analytics/RevenueDashboardPage'))
const FeeDuesPage              = lazy(() => import('@/pages/analytics/FeeDuesPage'))
const ChurnAnalysisPage        = lazy(() => import('@/pages/analytics/ChurnAnalysisPage'))
const EnquiryFunnelPage        = lazy(() => import('@/pages/analytics/EnquiryFunnelPage'))
const DuplicateMembersPage     = lazy(() => import('@/pages/analytics/DuplicateMembersPage'))

const PublicInvoicePage = lazy(() => import('@/pages/billing/PublicInvoicePage'))
const QRKioskPage           = lazy(() => import('@/pages/attendance/QRKioskPage'))
const BiometricDisplayPage  = lazy(() => import('@/pages/attendance/BiometricDisplayPage'))

const wrap = (el: React.ReactNode) => (
  <Suspense fallback={<LoadingSpinner fullPage />}>{el}</Suspense>
)

export const router = createBrowserRouter([
  { path: '/', element: <Navigate to="/dashboard" replace /> },

  // Public invoice viewer — no auth required (sent via WhatsApp)
  { path: '/invoice/:invoiceRef', element: wrap(<PublicInvoicePage />) },

  // QR check-in kiosk (runs on tablet at reception). It records visits, so the
  // tablet has to be signed in with a staff login.
  { path: '/qr-kiosk', element: <ProtectedRoute>{wrap(<QRKioskPage />)}</ProtectedRoute> },
  // Biometric scan display (runs on TV/monitor at reception). It shows member
  // details, so that screen has to be signed in with a staff login.
  { path: '/biometric-display', element: <ProtectedRoute>{wrap(<BiometricDisplayPage />)}</ProtectedRoute> },
  { path: '/subscriptions', element: <Navigate to="/memberships" replace /> },
  { path: '/subscriptions/new', element: <Navigate to="/memberships/new" replace /> },

  // Auth routes
  {
    element: <AuthLayout />,
    children: [
      { path: '/login',            element: wrap(<LoginPage />) },
      { path: '/forgot-password',  element: wrap(<ForgotPasswordPage />) },
      { path: '/reset-password',   element: wrap(<ResetPasswordPage />) },
    ],
  },

  // Protected routes
  {
    element: (
      <ProtectedRoute>
        <DashboardLayout />
      </ProtectedRoute>
    ),
    children: [
      { path: '/dashboard',              element: wrap(<DashboardPage />) },
      { path: '/members',                element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><MembersListPage /></RoleGuard>) },
      { path: '/members/new',            element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><AddMemberPage /></RoleGuard>) },
      { path: '/members/:id',            element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><MemberDetailPage /></RoleGuard>) },
      { path: '/enquiries',              element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><EnquiriesPage /></RoleGuard>) },
      { path: '/plans',                  element: <Navigate to="/membership-plans" replace /> },
      { path: '/membership-plans',       element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><PlansPage /></RoleGuard>) },
      { path: '/memberships',             element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><SubscriptionsListPage /></RoleGuard>) },
      { path: '/memberships/:id',         element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><SubscriptionDetailPage /></RoleGuard>) },
      { path: '/payments',               element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><PaymentsListPage /></RoleGuard>) },
      { path: '/classes',                element: wrap(<ClassesListPage />) },
      { path: '/classes/new',            element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><CreateClassPage /></RoleGuard>) },
      { path: '/classes/:id',            element: wrap(<ClassDetailPage />) },
      { path: '/bookings',               element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><BookingsListPage /></RoleGuard>) },
      { path: '/trainers',               element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><TrainersListPage /></RoleGuard>) },
      { path: '/trainers/new',           element: <Navigate to="/staff/new?role=trainer" replace /> },
      { path: '/trainers/:id',           element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><TrainerDetailPage /></RoleGuard>) },
      { path: '/trainers/:id/edit',      element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><TrainerEditPage /></RoleGuard>) },
      { path: '/attendance',             element: wrap(<AttendancePage />) },
      { path: '/promo-codes',            element: wrap(<RoleGuard allowedRoles={['owner']}><PromoCodesPage /></RoleGuard>) },
      { path: '/facilities',             element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><FacilitiesPage /></RoleGuard>) },
      { path: '/reports',                element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><ReportsPage /></RoleGuard>) },
      { path: '/reports/revenue',        element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><RevenueReportPage /></RoleGuard>) },
      { path: '/reports/attendance',       element: wrap(<PermissionGuard permission="reports.attendance"><AttendanceReportPage /></PermissionGuard>) },
      { path: '/reports/staff-attendance',              element: wrap(<RoleGuard allowedRoles={['owner', 'manager']}><StaffAttendanceReportPage /></RoleGuard>) },
      { path: '/reports/staff-attendance/:staffId',     element: wrap(<RoleGuard allowedRoles={['owner', 'manager']}><StaffAttendanceDetailPage /></RoleGuard>) },
      { path: '/reports/members',        element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><MembersReportPage /></RoleGuard>) },
      { path: '/reports/monthly',        element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><MonthlyReportPage /></RoleGuard>) },
      { path: '/reports/gst',            element: wrap(<RoleGuard allowedRoles={[]}><GSTReportPage /></RoleGuard>) },
      { path: '/reports/packages',       element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><PackagesReportPage /></RoleGuard>) },
      { path: '/reports/classes',        element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><ClassesReportPage /></RoleGuard>) },
      { path: '/reports/memberships',    element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><MembershipsReportPage /></RoleGuard>) },
      { path: '/reports/pt',             element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><PTReportPage /></RoleGuard>) },
      { path: '/reports/trainers/:id',   element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><TrainerReportPage /></RoleGuard>) },
      { path: '/inventory',               element: wrap(<RoleGuard allowedRoles={['superadmin', 'owner']}><InventoryPage /></RoleGuard>) },
      { path: '/purchases/vendors',       element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><VendorsPage /></RoleGuard>) },
      { path: '/purchases/direct',        element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><DirectPurchasePage /></RoleGuard>) },
      { path: '/purchases/direct/new',    element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><PurchaseFormPage /></RoleGuard>) },
      { path: '/purchases/direct/:id/edit', element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><PurchaseFormPage /></RoleGuard>) },
      { path: '/purchases/maintenance',    element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><MaintenancePage /></RoleGuard>) },
      { path: '/notifications',          element: wrap(<NotificationsPage />) },
      { path: '/audit-logs',             element: wrap(<RoleGuard allowedRoles={['superadmin']}><AuditLogsPage /></RoleGuard>) },
      { path: '/settings',               element: wrap(<SettingsPage />) },
      { path: '/diet-templates',         element: wrap(<RoleGuard allowedRoles={['superadmin']}><DietTemplatesPage /></RoleGuard>) },
      { path: '/training-templates',     element: wrap(<RoleGuard allowedRoles={['superadmin']}><TrainingTemplatesPage /></RoleGuard>) },
      { path: '/day-passes',             element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><DayPassesPage /></RoleGuard>) },
      { path: '/day-passes/:id',         element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><DayPassDetailPage /></RoleGuard>) },
      { path: '/expenses',               element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><ExpensesListPage /></RoleGuard>) },
      { path: '/foods',                  element: wrap(<RoleGuard allowedRoles={['superadmin']}><FoodsPage /></RoleGuard>) },
      { path: '/billing/invoices',        element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><InvoicesPage /></RoleGuard>) },
      { path: '/billing/invoices/new',    element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><InvoiceFormPage /></RoleGuard>) },
      { path: '/billing/receipts',        element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><ReceiptsPage /></RoleGuard>) },
      { path: '/billing/credit-notes',   element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><CreditNotesPage /></RoleGuard>) },
      { path: '/billing/tax-settings',   element: wrap(<RoleGuard allowedRoles={['owner']}><TaxSettingsPage /></RoleGuard>) },
      { path: '/memberships/transfer',   element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><MembershipTransferPage /></RoleGuard>) },
      { path: '/memberships/renew',      element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><MembershipRenewalPage /></RoleGuard>) },
      { path: '/memberships/upgrade',    element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><MembershipUpgradePage /></RoleGuard>) },
      { path: '/pt/packages',            element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><PTPackagesPage /></RoleGuard>) },
      { path: '/pt/sessions',            element: wrap(<PTSessionsPage />) },
      // Month 3: Coaching loop
      { path: '/coaching/exercises',     element: wrap(<RoleGuard allowedRoles={['superadmin']}><ExerciseLibraryPage /></RoleGuard>) },
      { path: '/coaching/workouts',      element: wrap(<RoleGuard allowedRoles={['superadmin']}><WorkoutAssignmentsPage /></RoleGuard>) },
      { path: '/coaching/workouts-old',  element: wrap(<RoleGuard allowedRoles={['superadmin']}><WorkoutAssignmentsOldPage /></RoleGuard>) },
      { path: '/coaching/diet',          element: wrap(<RoleGuard allowedRoles={['superadmin']}><DietAssignmentsPage /></RoleGuard>) },
      { path: '/coaching/logs',          element: wrap(<RoleGuard allowedRoles={['superadmin']}><WorkoutLogsPage /></RoleGuard>) },
      { path: '/coaching/feedback',      element: wrap(<RoleGuard allowedRoles={['superadmin']}><TrainerFeedbackPage /></RoleGuard>) },
      // Month 4: Retention workspace
      { path: '/retention/measurements', element: wrap(<RoleGuard allowedRoles={['superadmin']}><BodyMeasurementsPage /></RoleGuard>) },
      { path: '/retention/photos',       element: wrap(<RoleGuard allowedRoles={['superadmin']}><ProgressPhotosPage /></RoleGuard>) },
      { path: '/retention/workspace',    element: wrap(<RoleGuard allowedRoles={['superadmin']}><RetentionWorkspacePage /></RoleGuard>) },
      { path: '/crm/trials',             element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><TrialVisitsPage /></RoleGuard>) },
      { path: '/waivers',                element: wrap(<RoleGuard allowedRoles={['superadmin']}><WaiversPage /></RoleGuard>) },
      // Month 6: Loyalty, POS, Commissions, Branches
      { path: '/loyalty',                element: wrap(<RoleGuard allowedRoles={['superadmin']}><LoyaltyPage /></RoleGuard>) },
      { path: '/pos',                    element: wrap(<RoleGuard allowedRoles={['superadmin']}><POSPage /></RoleGuard>) },
      { path: '/commissions',            element: wrap(<RoleGuard allowedRoles={['superadmin']}><CommissionsPage /></RoleGuard>) },
      { path: '/branches',               element: wrap(<RoleGuard allowedRoles={['superadmin']}><BranchesPage /></RoleGuard>) },
      { path: '/lockers',                element: wrap(<RoleGuard allowedRoles={['superadmin']}><LockersPage /></RoleGuard>) },
      { path: '/staff',                  element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><StaffListPage /></RoleGuard>) },
      { path: '/staff/new',              element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><StaffFormPage /></RoleGuard>) },
      { path: '/staff/:id/edit',         element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><StaffFormPage /></RoleGuard>) },
      { path: '/staff/attendance',       element: wrap(<RoleGuard allowedRoles={['superadmin']}><StaffAttendancePage /></RoleGuard>) },
      { path: '/staff/payroll',          element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><StaffPayrollPage /></RoleGuard>) },

      // Form pages (full-page create/edit)
      { path: '/bookings/new',                   element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><BookingFormPage /></RoleGuard>) },
      { path: '/day-passes/new',                 element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><DayPassFormPage /></RoleGuard>) },
      { path: '/day-passes/:id/edit',            element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><DayPassFormPage /></RoleGuard>) },
      { path: '/plans/new',                      element: <Navigate to="/membership-plans/new" replace /> },
      { path: '/plans/:id/edit',                 element: <Navigate to="/membership-plans/:id/edit" replace /> },
      { path: '/membership-plans/new',           element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><PlanFormPage /></RoleGuard>) },
      { path: '/membership-plans/:id/edit',      element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><PlanFormPage /></RoleGuard>) },
      { path: '/memberships/new',                element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><SubscriptionFormPage /></RoleGuard>) },
      { path: '/enquiries/new',                  element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><EnquiryFormPage /></RoleGuard>) },
      { path: '/enquiries/:id/edit',             element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><EnquiryFormPage /></RoleGuard>) },
      { path: '/promo-codes/new',                element: wrap(<RoleGuard allowedRoles={['owner']}><PromoCodeFormPage /></RoleGuard>) },
      { path: '/promo-codes/:id/edit',           element: wrap(<RoleGuard allowedRoles={['owner']}><PromoCodeFormPage /></RoleGuard>) },
      { path: '/expenses/new',                   element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><ExpenseFormPage /></RoleGuard>) },
      { path: '/expenses/:id/edit',              element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><ExpenseFormPage /></RoleGuard>) },
      { path: '/coaching/exercises/new',         element: wrap(<RoleGuard allowedRoles={['superadmin']}><ExerciseFormPage /></RoleGuard>) },
      { path: '/coaching/exercises/:id/edit',    element: wrap(<RoleGuard allowedRoles={['superadmin']}><ExerciseFormPage /></RoleGuard>) },
      { path: '/coaching/workouts/new',          element: wrap(<RoleGuard allowedRoles={['superadmin']}><WorkoutAssignmentFormPage /></RoleGuard>) },
      { path: '/coaching/diet/new',              element: wrap(<RoleGuard allowedRoles={['superadmin']}><DietAssignmentFormPage /></RoleGuard>) },
      { path: '/coaching/logs/new',              element: wrap(<RoleGuard allowedRoles={['superadmin']}><WorkoutLogFormPage /></RoleGuard>) },
      { path: '/coaching/feedback/new',          element: wrap(<RoleGuard allowedRoles={['superadmin']}><TrainerFeedbackFormPage /></RoleGuard>) },
      { path: '/retention/measurements/new',     element: wrap(<RoleGuard allowedRoles={['superadmin']}><BodyMeasurementFormPage /></RoleGuard>) },
      { path: '/retention/photos/new',           element: wrap(<RoleGuard allowedRoles={['superadmin']}><ProgressPhotoFormPage /></RoleGuard>) },
      { path: '/retention/workspace/new',        element: wrap(<RoleGuard allowedRoles={['superadmin']}><RetentionRiskFormPage /></RoleGuard>) },
      { path: '/pt/packages/new',                element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><PTPackageFormPage /></RoleGuard>) },
      { path: '/pt/packages/:id',               element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><PTPackageFormPage /></RoleGuard>) },
      { path: '/pt/enroll',                      element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><PTEnrollPage /></RoleGuard>) },
      { path: '/crm/trials/new',                 element: wrap(<RoleGuard allowedRoles={['owner', 'reception', 'manager']}><TrialVisitFormPage /></RoleGuard>) },
      { path: '/waivers/new',                    element: wrap(<RoleGuard allowedRoles={['superadmin']}><WaiverFormPage /></RoleGuard>) },
      { path: '/commissions/rules/new',          element: wrap(<RoleGuard allowedRoles={['superadmin']}><CommissionRuleFormPage /></RoleGuard>) },
      { path: '/branches/new',                   element: wrap(<RoleGuard allowedRoles={['superadmin']}><BranchFormPage /></RoleGuard>) },
      { path: '/foods/new',                      element: wrap(<RoleGuard allowedRoles={['superadmin']}><FoodFormPage /></RoleGuard>) },
      { path: '/foods/:id/edit',                 element: wrap(<RoleGuard allowedRoles={['superadmin']}><FoodFormPage /></RoleGuard>) },
      { path: '/diet-templates/new',             element: wrap(<RoleGuard allowedRoles={['superadmin']}><DietTemplateFormPage /></RoleGuard>) },
      { path: '/diet-templates/:id/edit',        element: wrap(<RoleGuard allowedRoles={['superadmin']}><DietTemplateFormPage /></RoleGuard>) },
      { path: '/training-templates/new',         element: wrap(<RoleGuard allowedRoles={['superadmin']}><TrainingTemplateFormPage /></RoleGuard>) },
      { path: '/training-templates/:id/edit',    element: wrap(<RoleGuard allowedRoles={['superadmin']}><TrainingTemplateFormPage /></RoleGuard>) },

      { path: '/superadmin/users',        element: wrap(<RoleGuard allowedRoles={['superadmin']}><UserManagementPage /></RoleGuard>) },
      { path: '/superadmin/entitlements', element: wrap(<RoleGuard allowedRoles={['superadmin']}><EntitlementsPage /></RoleGuard>) },
      { path: '/analytics/attendance',    element: wrap(<RoleGuard allowedRoles={['superadmin']}><AttendanceDashboardPage /></RoleGuard>) },
      { path: '/analytics/revenue',       element: wrap(<RoleGuard allowedRoles={['superadmin']}><RevenueDashboardPage /></RoleGuard>) },
      { path: '/analytics/fee-dues',      element: wrap(<RoleGuard allowedRoles={['superadmin']}><FeeDuesPage /></RoleGuard>) },
      { path: '/analytics/churn',         element: wrap(<RoleGuard allowedRoles={['superadmin']}><ChurnAnalysisPage /></RoleGuard>) },
      { path: '/analytics/enquiry-funnel',element: wrap(<RoleGuard allowedRoles={['superadmin']}><EnquiryFunnelPage /></RoleGuard>) },
      { path: '/analytics/duplicates',    element: wrap(<RoleGuard allowedRoles={['superadmin']}><DuplicateMembersPage /></RoleGuard>) },

      { path: '/403',                    element: wrap(<ForbiddenPage />) },
      { path: '*',                       element: wrap(<NotFoundPage />) },
    ],
  },
])
