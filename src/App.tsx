import { BrowserRouter } from "react-router";
import { ModalsProvider } from "@mantine/modals";
import { Notifications } from "@mantine/notifications";
import AuthProvider from "./auth/AuthProvider";
import { useIsMobile } from "./hooks/useIsMobile";
import { UserProvider } from "./context/UserContext";
import AppRoutes from "./AppRoutes";
import { TransactionDataProvider } from "./context/TransactionData";
import { TransactionEntryProvider } from "./context/TransactionEntry";
import { UnusualProvider } from "./context/UnusualContext";
import { AppearanceProvider } from "./theme/Appearance";

// Phones: messages sit just above the tab bar, so they never cover it, the + button or the header.
const AppNotifications = () => {
  const isMobile = useIsMobile();
  return (
    <Notifications
      position={isMobile ? "bottom-center" : "bottom-right"}
      limit={3}
    />
  );
};

const App = () => (
  <BrowserRouter>
    <AuthProvider>
      <AppearanceProvider>
        <ModalsProvider>
          <AppNotifications />
          <UserProvider>
            <TransactionDataProvider>
              <UnusualProvider>
                <TransactionEntryProvider>
                  <AppRoutes />
                </TransactionEntryProvider>
              </UnusualProvider>
            </TransactionDataProvider>
          </UserProvider>
        </ModalsProvider>
      </AppearanceProvider>
    </AuthProvider>
  </BrowserRouter>
);

export default App;
