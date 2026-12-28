"use server";

import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { selfSignupPilotEnabled } from "@/lib/pilot-registration";

function clean(value: FormDataEntryValue | null) {
  return String(value ?? "").trim();
}

export async function registerBarberShop(formData: FormData) {
  if (selfSignupPilotEnabled()) redirect("/cadastro");
  const tradeName = clean(formData.get("tradeName"));
  const ownerName = clean(formData.get("ownerName"));
  const document = clean(formData.get("document")).replace(/\D/g, "");
  const email = clean(formData.get("email")).toLowerCase();
  const phone = clean(formData.get("phone"));
  const city = clean(formData.get("city"));
  const state = clean(formData.get("state")).toUpperCase().slice(0, 2);
  // A administração define os recursos de cada empresa durante o piloto.
  const requestedPlan = "ESSENTIAL";

  if (!tradeName || !ownerName || ![11,14].includes(document.length) || !email.includes("@") || !phone || !city || state.length !== 2) {
    redirect("/cadastro?erro=dados");
  }

  let existing = null;

  try {
    existing = await prisma.barberShop.findUnique({ where: { document } });
  } catch (error) {
    console.error("Failed to check existing barber shop", error);
    redirect("/cadastro?erro=banco");
  }

  if (existing) redirect("/cadastro?erro=documento");

  try {
    await prisma.barberShop.create({
      data: {
        tradeName,
        legalName: clean(formData.get("legalName")) || null,
        document,
        ownerName,
        email,
        phone,
        whatsapp: clean(formData.get("whatsapp")) || null,
        address: clean(formData.get("address")) || null,
        city,
        state,
        requestedPlan,
        status: "PENDING",
        accessReleased: false,
      },
    });
  } catch (error) {
    console.error("Failed to create barber shop", error);
    redirect("/cadastro?erro=banco");
  }

  redirect("/cadastro?sucesso=1");
}

