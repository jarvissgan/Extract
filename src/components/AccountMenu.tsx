import { ActionIcon, Avatar, Button, Menu, Text } from "@mantine/core";
import { IconCheck, IconHeart, IconLogin, IconLogout, IconMoon, IconSettings, IconSun } from "@tabler/icons-react";
import { useNavigate } from "react-router";
import { useAuth0 } from "@auth0/auth0-react";
import { useLogin } from "../auth/useLogin";
import { useCurrentUser } from "../context/UserContext";
import { useAppearance, type Appearance } from "../theme/Appearance";

const APPEARANCE_ITEMS: { value: Appearance; label: string; Icon: typeof IconSun }[] = [
  { value: "light", label: "Light", Icon: IconSun },
  { value: "dark", label: "Dark", Icon: IconMoon },
  { value: "a", label: "A mode", Icon: IconHeart },
];

// Header account menu on phones, where there's no sidebar: appearance, Settings and Log out.
const AccountMenu = () => {
  const { isAuthenticated, logout, user: authUser } = useAuth0();
  const login = useLogin();
  const { user, status } = useCurrentUser();
  const navigate = useNavigate();
  const { appearance, setAppearance } = useAppearance();

  if (!isAuthenticated) {
    return (
      <Button size="compact-md" leftSection={<IconLogin size={16} />} onClick={() => login("/setup")}>
        Log in
      </Button>
    );
  }

  const name = user?.username || authUser?.name;
  return (
    <Menu position="bottom-end" width={220} withinPortal>
      <Menu.Target>
        <ActionIcon variant="subtle" radius="xl" size={40} aria-label="Account menu">
          <Avatar color="initials" name={name} radius="xl" size={34} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>
          <Text size="sm" fw={600} c="var(--mantine-color-text)" truncate>
            {name}
          </Text>
          <Text size="xs" truncate>
            {user?.email || authUser?.email}
          </Text>
        </Menu.Label>
        <Menu.Divider />
        <Menu.Label>Appearance</Menu.Label>
        {APPEARANCE_ITEMS.map(({ value, label, Icon }) => (
          <Menu.Item
            key={value}
            leftSection={<Icon size={16} />}
            rightSection={appearance === value ? <IconCheck size={16} /> : null}
            onClick={() => setAppearance(value)}
          >
            {label}
          </Menu.Item>
        ))}
        <Menu.Divider />
        {status === "ready" && (
          <Menu.Item leftSection={<IconSettings size={16} />} onClick={() => navigate("/settings")}>
            Settings
          </Menu.Item>
        )}
        <Menu.Item
          color="red"
          leftSection={<IconLogout size={16} />}
          onClick={() => logout({ logoutParams: { returnTo: window.location.origin } })}
        >
          Log out
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
};

export default AccountMenu;
