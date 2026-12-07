import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { ToastProvider } from './contexts/ToastContext'
import { RequireAuth } from './components/RouteGuards'
import ErrorBoundary from './components/ErrorBoundary'
import LoadingSkeleton from './components/LoadingSkeleton'
import WorkspaceLayout from './components/WorkspaceLayout'

const CustomerHome = lazy(() => import('./pages/CustomerHome'))
const CustomerAIAnalysis = lazy(() => import('./pages/CustomerAIAnalysis'))
const CustomerRepairDetail = lazy(() => import('./pages/CustomerRepairDetail'))
const CustomerRepairRequest = lazy(() => import('./pages/CustomerRepairRequest'))
const Home = lazy(() => import('./pages/Home'))
const Login = lazy(() => import('./pages/Login'))
const NotFound = lazy(() => import('./pages/NotFound'))
const Register = lazy(() => import('./pages/Register'))
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'))
const ResetPassword = lazy(() => import('./pages/ResetPassword'))
const CustomerChat = lazy(() => import('./pages/CustomerChat'))
const TechnicianHome = lazy(() => import('./pages/TechnicianHome'))
const TechnicianProfile = lazy(() => import('./pages/TechnicianProfile'))
const TechnicianRepairDetail = lazy(() => import('./pages/TechnicianRepairDetail'))

function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <ErrorBoundary>
            <Suspense fallback={<LoadingSkeleton label="Loading FixFlow page" />}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register role="customer" />} />
                <Route path="/register-technician" element={<Register role="technician" />} />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route element={<RequireAuth roles={['customer']} />}>
                  <Route element={<WorkspaceLayout kind="customer" />}>
                    <Route path="/customer" element={<CustomerHome />} />
                    <Route path="/customer/request" element={<CustomerRepairRequest />} />
                    <Route path="/customer/requests/:id" element={<CustomerRepairDetail />} />
                    <Route path="/customer/requests/:id/analysis" element={<CustomerAIAnalysis />} />
                    <Route path="/customer/chat/:id" element={<CustomerChat />} />
                    <Route path="/customer/technician/:id" element={<TechnicianProfile />} />
                  </Route>
                </Route>
                <Route element={<RequireAuth roles={['technician']} />}>
                  <Route element={<WorkspaceLayout kind="technician" />}>
                    <Route path="/technician" element={<TechnicianHome />} />
                    <Route path="/technician/requests/:id" element={<TechnicianRepairDetail />} />
                    <Route path="/technician/chat/:id" element={<CustomerChat />} />
                  </Route>
                </Route>
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}

export default App
