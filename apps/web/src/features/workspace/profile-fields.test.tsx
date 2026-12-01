// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TagsField } from "./profile-fields";

afterEach(cleanup);

it("adds custom skills using Enter and deduplicates accents and casing", () => {
  const update = vi.fn();
  render(
    <TagsField
      label="Competências"
      values={["Comunicação"]}
      onChange={update}
    />,
  );
  const input = screen.getByRole("textbox", { name: "Competências" });
  fireEvent.change(input, { target: { value: "comunicacao, Power BI" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(update).toHaveBeenCalledWith(["Comunicação", "Power BI"]);
  fireEvent.click(screen.getByRole("button", { name: "Remover Comunicação" }));
  expect(update).toHaveBeenLastCalledWith([]);
});
