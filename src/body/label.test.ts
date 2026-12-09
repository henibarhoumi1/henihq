import { describe, expect, it } from "vitest";
import { origin, parseLabel, validBarcode } from "./label";

describe("nutrition label", () => {
  it("reads a French label with two columns", () => {
    const t = `Valeurs nutritionnelles moyennes  Pour 100 g  Par portion (30 g)
Energie 1650 kJ / 394 kcal  495 kJ / 118 kcal
Matières grasses 12,5 g 3,8 g
dont acides gras saturés 6,1 g 1,8 g
Glucides 62 g 18,6 g
dont sucres 28 g 8,4 g
Protéines 6,8 g 2 g
Sel 0,45 g 0,14 g`;
    expect(parseLabel(t)).toMatchObject({
      kcal: 394,
      fat: 12.5,
      carbs: 62,
      sugar: 28,
      protein: 6.8,
      salt: 0.45,
      serving: 30,
      per: "g",
      check: "ok",
    });
  });
  it("reads English, converts kJ, sodium to salt", () => {
    const t = `Nutrition Facts per 100ml\nEnergy 180 kJ\nTotal Fat 1.5g\nSaturated fat 1g\nCarbohydrate 4.8g\nSugars 4.8g\nProtein 3.2g\nSodium 0.04g`;
    expect(parseLabel(t)).toMatchObject({ kcal: 43, fat: 1.5, carbs: 4.8, protein: 3.2, salt: 0.1, per: "ml" });
  });
  it("survives common OCR mistakes", () => {
    const t = `ENERGIE\n1 789 kJ 427 kcal\nLipides 2O g\nGlucides 5O,2 9\nProteines 7.1g`;
    const v = parseLabel(t);
    expect(v.kcal).toBe(427);
    expect(v.fat).toBe(20);
    expect(v.carbs).toBe(50.2);
    expect(v.protein).toBe(7.1);
    expect(v.check).toBe("ok");
  });
  it("reads what OCR really gives back from a phone photo", () => {
    const t = `Valeurs nutritionnelles Pour 100g Par portion 30
Energie 1650 kJ / 394 kcal 495 kJ / 118 ke:
Matiéres grasses 1259 389
dont acides gras saturés 619 189
Glucides 62g 18,69
dont sucres 289 849
Protéines 68g 29
Sel 0459 0149`;
    expect(parseLabel(t)).toMatchObject({
      kcal: 394,
      fat: 12.5,
      carbs: 62,
      protein: 6.8,
      sugar: 28,
      salt: 0.45,
      check: "ok",
    });
    const t2 = `Matières grasses 12,59 389\nGlucides 62g 18,6g\nProtéines 68g 2g\nSel 0,459 0149\nEnergie 1650 kJ / 394 kcal`;
    expect(parseLabel(t2)).toMatchObject({ kcal: 394, fat: 12.5, carbs: 62, protein: 6.8, salt: 0.45 });
  });
  it("flags numbers that don't add up", () => {
    expect(parseLabel("Energie 900 kcal\nLipides 1 g\nGlucides 10 g\nProtéines 2 g").check).toBe("off");
  });
  it("checks barcodes and knows Tunisian ones", () => {
    expect(validBarcode("6191234567892")).toBe(false);
    expect(validBarcode("3017620422003")).toBe(true); // a real EAN-13
    expect(origin("6194001234567")).toBe("Tunisia");
    expect(origin("3017620422003")).toBe("France");
  });
});
