import { describe, expect, it } from "vitest";
import { storeZip } from "@/lib/zip/store-zip";

describe("storeZip", () => {
  it("stores each file's bytes uncompressed", () => {
    const zip = storeZip([
      {
        name: "export.json",
        data: new TextEncoder().encode('{"tables":{}}\n'),
      },
      {
        name: "csv/financial_accounts.csv",
        data: new TextEncoder().encode("name\r\n'=Rent\r\n"),
      },
    ]);
    const text = new TextDecoder().decode(zip);
    expect(text).toContain("export.json");
    expect(text).toContain('{"tables":{}}');
    expect(text).toContain("csv/financial_accounts.csv");
    expect(text).toContain("'=Rent");
    expect(zip[0]).toBe(0x50);
    expect(zip[1]).toBe(0x4b);
  });
});
