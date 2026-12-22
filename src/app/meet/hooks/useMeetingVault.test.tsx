import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { vaultRequest, VaultRequestError, askVault } from "@/lib/vaults";
import { useMeetingVault } from "./useMeetingVault";

vi.mock("@/lib/vaults", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/vaults")>(), vaultRequest: vi.fn(), askVault: vi.fn()
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("waits for a host seat and keeps private questions private after a failed reconnect", async () => {
  const root = createRoot(document.createElement("div"));
  const token = async () => "test";
  let vault!: ReturnType<typeof useMeetingVault>;
  function Harness({seat}: {seat:string | null}) {
    vault = useMeetingVault(seat, "owner", token);
    return null;
  }
  const request = vi.mocked(vaultRequest);
  request.mockResolvedValueOnce([{id:"report", name:"Report"}]);
  await act(async () => root.render(<Harness seat={null}/>));
  expect(request).toHaveBeenCalledWith(token, "", expect.anything());
  expect(vault.listing?.items[0].name).toBe("Report");
  request.mockClear();
  expect(vault.privateAsk).toBeUndefined();
  await act(async () => vault.setRequested("report"));
  expect(request).not.toHaveBeenCalled();
  expect(vault.privateAsk).toBeDefined();
  request.mockResolvedValueOnce({id:"report", name:"Report"}).mockResolvedValueOnce({terms:[]})
    .mockResolvedValueOnce([{id:"document",name:"Quarterly report",status:"ready"}])
    .mockResolvedValueOnce({items:[]});
  await act(async () => root.render(<Harness seat="host"/>));
  expect(vault.selected?.id).toBe("report");
  expect(vault.documents).toHaveLength(1);
  act(() => vault.focusDocument("document"));
  expect(request).toHaveBeenCalledWith(token, "/meeting/selection", expect.objectContaining({
    headers: {"x-stash-vault-seat":"host"}, body: JSON.stringify({vaultId:"report"})
  }));
  const ask = vi.mocked(askVault);
  ask.mockRejectedValueOnce(new VaultRequestError(409, "Select your vault again before asking a private question."))
    .mockRejectedValueOnce(new Error("Still offline"));
  request.mockResolvedValueOnce({id:"report",name:"Report"});
  await act(async () => {
    await expect(vault.privateAsk!("private",new AbortController().signal)).rejects.toThrow("Still offline");
  });
  expect(ask).toHaveBeenCalledTimes(2);
  expect(ask.mock.calls.every(call => call[1] === "report" && call[3]?.seat === "host")).toBe(true);
  expect(ask.mock.calls.every(call => call[3]?.documentIds?.[0] === "document")).toBe(true);
  request.mockRejectedValueOnce(new Error("Unavailable"));
  await act(async () => root.render(<Harness seat="new-seat"/>));
  expect(vault.error).toBe("Unavailable");
  await expect(vault.privateAsk!("private",new AbortController().signal)).rejects.toThrow();
  request.mockResolvedValueOnce(null);
  await act(async () => vault.select(null));
  expect(vault.privateAsk).toBeUndefined();
  await act(async () => root.unmount());
});
