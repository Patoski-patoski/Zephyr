import { useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { authFetch } from "../../../../../../core/query/authClient";
import { useWallet } from "@solana/wallet-adapter-react";
import { useAuthStore } from "../../../../../../features/auth/auth.store";

export interface UserProfile {
  id: string;
  walletAddress: string;
  username: string | null;
  displayName: string | null;
  bio: string | null;
  avatar: string | null;
  twitter: string | null;
  discord: string | null;
  telegram: string | null;
  lastSocialsUpdate: string | null;
  createdAt: string;
  updatedAt?: string;
}

interface GetUserResponse {
  success: boolean;
  user: UserProfile;
}

interface UpdateUserResponse {
  success: boolean;
  user: UserProfile;
}

interface UpdateUserInput {
  username?: string;
  displayName?: string;
  bio?: string;
  avatar?: string;
  twitter?: string;
  discord?: string;
  telegram?: string;
}

export function useUserProfile() {
  const { publicKey } = useWallet();
  const queryClient = useQueryClient();
  const walletAddress = publicKey?.toBase58();
  const { user, accessToken, setAuth } = useAuthStore();

  const { data: profile, isLoading: isLoadingProfile } = useQuery({
    queryKey: ["user-profile", walletAddress],
    queryFn: async (): Promise<UserProfile | null> => {
      if (!walletAddress) return null;
      try {
        const res = await authFetch<GetUserResponse>(
          `/api/v1/users/${walletAddress}`,
        );
        if (res.success) return res.user;
        return null;
      } catch {
        return null;
      }
    },
    enabled: !!walletAddress,
  });

  const updateMutation = useMutation({
    mutationFn: async (input: UpdateUserInput) => {
      if (!walletAddress) throw new Error("No wallet connected");
      const res = await authFetch<UpdateUserResponse>(
        `/api/v1/users/${walletAddress}`,
        {
          method: "PUT",
          body: JSON.stringify(input),
        },
      );
      if (!res.success) throw new Error("Failed to update profile");
      return res.user;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["user-profile", walletAddress], data);

      // Patch auth store if displayName or avatar changed (affects navbar)
      if (user && accessToken) {
        setAuth(
          {
            ...user,
            ...(data.displayName !== undefined && {
              displayName: data.displayName ?? "",
            }),
            ...(data.avatar !== undefined && {
              avatar: data.avatar ?? user.avatar,
            }),
          },
          accessToken,
        );
        queryClient.invalidateQueries({ queryKey: ["auth-me"] });
      }
    },
  });

  const updateProfile = useCallback(
    async (input: UpdateUserInput) => {
      return updateMutation.mutateAsync(input);
    },
    [updateMutation],
  );

  const uploadAvatarMutation = useMutation({
    mutationFn: async (file: File) => {
      if (!walletAddress) throw new Error("No wallet connected");
      const formData = new FormData();
      formData.append("avatar", file);

      const res = await authFetch<UpdateUserResponse>(
        `/api/v1/users/${walletAddress}/avatar`,
        {
          method: "POST",
          body: formData,
        },
      );
      if (!res.success) throw new Error("Failed to upload avatar");
      return res.user;
    },
    onSuccess: (data) => {
      // 1. Update the user-profile cache immediately
      queryClient.setQueryData(["user-profile", walletAddress], data);

      // 2. Patch Zustand auth store so navbar/portfolio update instantly
      if (user && accessToken) {
        setAuth({ ...user, avatar: data.avatar ?? user.avatar }, accessToken);
      }

      // 3. Invalidate all queries that carry avatar data (staggered)
      const queryKeysToInvalidate = [
        ["auth-me"],
        ["user-profile", walletAddress],
        ["leaderboard"],
        ["social-feed"],
        ["trades"],
        ["top-trades"],
        ["first-callers"],
        ["master-vaults-by-pda"],
        ["trader-profile"],
      ];

      queryKeysToInvalidate.forEach((key, i) => {
        setTimeout(() => {
          queryClient.invalidateQueries({ queryKey: key, exact: false });
        }, i * 200);
      });
    },
  });

  const uploadAvatar = useCallback(
    async (file: File) => {
      return uploadAvatarMutation.mutateAsync(file);
    },
    [uploadAvatarMutation],
  );

  return {
    profile,
    isLoading: isLoadingProfile,
    isSaving: updateMutation.isPending || uploadAvatarMutation.isPending,
    isUploading: uploadAvatarMutation.isPending,
    error:
      updateMutation.error instanceof Error
        ? updateMutation.error.message
        : uploadAvatarMutation.error instanceof Error
          ? uploadAvatarMutation.error.message
          : null,
    updateProfile,
    uploadAvatar,
  };
}
