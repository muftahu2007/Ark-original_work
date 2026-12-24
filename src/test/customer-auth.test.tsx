import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const authState = {
  user: null as { id: string; email: string } | null,
  signInWithPassword: vi.fn(),
  signInWithOAuth: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
};

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({
        data: { session: authState.user ? { user: authState.user } : null },
      })),
      onAuthStateChange: vi.fn(() => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      })),
      signInWithPassword: (...args: unknown[]) => authState.signInWithPassword(...args),
      signInWithOAuth: (...args: unknown[]) => authState.signInWithOAuth(...args),
      signUp: (...args: unknown[]) => authState.signUp(...args),
      signOut: (...args: unknown[]) => authState.signOut(...args),
    },
  },
}));

import { CustomerAuthDialog } from "@/components/eshop/CustomerAuthDialog";
import { CustomerAuthProvider, useCustomerAuth } from "@/lib/customer-auth";

function CheckoutHarness({ onCheckout }: { onCheckout: () => void }) {
  const { user, openAuthDialog } = useCustomerAuth();
  return (
    <div>
      <span data-testid="auth-status">{user ? user.email : "signed-out"}</span>
      <button
        type="button"
        onClick={() => {
          if (!user) {
            openAuthDialog("signin", onCheckout);
            return;
          }
          onCheckout();
        }}
      >
        Checkout
      </button>
    </div>
  );
}

describe("CustomerAuthProvider and CustomerAuthDialog", () => {
  beforeEach(() => {
    authState.user = null;
    authState.signInWithPassword.mockReset();
    authState.signInWithOAuth.mockReset();
    authState.signUp.mockReset();
    authState.signOut.mockReset();
  });

  it("blocks checkout when signed out and opens the sign-in/sign-up dialog", async () => {
    const onCheckout = vi.fn();
    render(
      <CustomerAuthProvider>
        <CheckoutHarness onCheckout={onCheckout} />
        <CustomerAuthDialog />
      </CustomerAuthProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Checkout" }));

    expect(onCheckout).not.toHaveBeenCalled();
    expect(await screen.findByText("Sign in to continue your enquiry")).toBeInTheDocument();
  });

  it("allows checkout immediately when signed in", async () => {
    authState.user = { id: "u1", email: "buyer@example.com" };
    const onCheckout = vi.fn();

    render(
      <CustomerAuthProvider>
        <CheckoutHarness onCheckout={onCheckout} />
        <CustomerAuthDialog />
      </CustomerAuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("auth-status")).toHaveTextContent("buyer@example.com");
    });

    fireEvent.click(screen.getByRole("button", { name: "Checkout" }));
    expect(onCheckout).toHaveBeenCalledTimes(1);
  });

  it("validates password match on sign up and calls supabase.auth.signUp", async () => {
    authState.signUp.mockResolvedValue({
      data: { user: { id: "u2" }, session: null },
      error: null,
    });

    render(
      <CustomerAuthProvider>
        <CheckoutHarness onCheckout={vi.fn()} />
        <CustomerAuthDialog />
      </CustomerAuthProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Checkout" }));
    fireEvent.click(await screen.findByRole("tab", { name: "Create account" }));

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "new@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret123" } });
    fireEvent.change(screen.getByLabelText("Repeat password"), { target: { value: "different" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("don’t match");
    expect(authState.signUp).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Repeat password"), { target: { value: "secret123" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => {
      expect(authState.signUp).toHaveBeenCalledWith(
        expect.objectContaining({ email: "new@example.com", password: "secret123" }),
      );
    });
    expect(await screen.findByRole("status")).toHaveTextContent("Check your email");
  });

  it("starts Google OAuth when Continue with Google is clicked", async () => {
    authState.signInWithOAuth.mockResolvedValue({
      data: { provider: "google", url: "https://accounts.google.com" },
      error: null,
    });

    render(
      <CustomerAuthProvider>
        <CheckoutHarness onCheckout={vi.fn()} />
        <CustomerAuthDialog />
      </CustomerAuthProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Checkout" }));
    fireEvent.click(await screen.findByRole("button", { name: "Continue with Google" }));

    await waitFor(() => {
      expect(authState.signInWithOAuth).toHaveBeenCalledWith(
        expect.objectContaining({ provider: "google" }),
      );
    });
  });
});
