import { useCallback } from "react";
import { notifications } from "@mantine/notifications";
import api from "../lib/api";
import { parseJson, type UserPreferences } from "../lib/types";
import { useCurrentUser } from "../context/UserContext";
import { userSchema } from "../../shared/schemas.js";

// Saves the whole account with some preference changes applied.
export const useSaveAccount = () => {
  const { user, sqid, preferences, refreshUser } = useCurrentUser();
  return useCallback(
    async (changes: { username?: string; preferences?: Partial<UserPreferences> }) => {
      const body = {
        username: changes.username ?? user?.username,
        account_status: parseJson(user?.account_status, { status: "active" }),
        preference_json: { ...preferences, ...changes.preferences },
      };
      const parsed = userSchema.safeParse(body);
      if (!parsed.success) {
        notifications.show({ title: "Couldn't save", message: parsed.error.issues[0]?.message ?? "Check the values and try again.", color: "red" });
        return false;
      }
      try {
        await api.put(`/user/${sqid}`, parsed.data);
        await refreshUser();
        return true;
      } catch {
        notifications.show({ title: "Couldn't save", message: "Issues contacting server. Try again later.", color: "red" });
        return false;
      }
    },
    [user, sqid, preferences, refreshUser]
  );
};

