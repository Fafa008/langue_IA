"use client";
import Link from "next/link";
import Alert from "@/components/ui/Alert";
import Button from "@/components/ui/Button";
import Checkbox from "@/components/ui/Checkbox";
import FormField from "@/components/ui/FormField";
import FormSection from "@/components/ui/FormSection";
import Input from "@/components/ui/Input";
import PasswordInput from "@/components/ui/PasswordInput";
import { useInscription, type ResultatInscription } from "@/hooks/useAuth";
import { useForm } from "@/hooks/useForm";
import { useFormules } from "@/hooks/useFormules";
import { ErreurInscription, messageErreurInscription } from "@/lib/inscription";
import { formatEmail, formatNom, formatPrenom, normaliserEspaces } from "@/lib/saisie";
import { ROUTES } from "@/lib/routes";
import { validateRegister } from "@/lib/validation/auth";
import type { RegisterFormValues, RegisterPayload } from "@/types/auth";
import type { CodeLangue } from "@/types/langue";
import AuthHeading from "./AuthHeading";
import FormulePicker from "./FormulePicker";
import LanguePicker from "./LanguePicker";
import PasswordStrengthMeter from "./PasswordStrengthMeter";
import RegisterSuccess from "./RegisterSuccess";

const INITIAL_VALUES: RegisterFormValues = {
  prenom: "",
  nom: "",
  email: "",
  dateNaissance: "",
  langues: [],
  idFormule: null,
  motDePasse: "",
  confirmation: "",
  accepteConditions: false,
};

/** Valeurs du formulaire (déjà validées) → données envoyées à l'API. */
function toPayload(v: RegisterFormValues): RegisterPayload {
  return {
    prenom: normaliserEspaces(v.prenom),
    nom: normaliserEspaces(v.nom),
    email: v.email.trim().toLowerCase(),
    motDePasse: v.motDePasse,
    dateNaissance: v.dateNaissance,
    langues: v.langues,
    idFormule: v.idFormule as number,
  };
}

/** Date du jour au format AAAA-MM-JJ, en heure locale (toISOString() renvoie la date UTC). */
function today(): string {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 10);
}

interface RegisterFormProps {
  langueInitiale?: CodeLangue;
  /** Appelé après création du compte et connexion automatique (parcours en 3 étapes). */
  onInscrit?: (resultat: ResultatInscription) => void;
  /** Compte déjà créé lors d'un retour à l'étape 1 depuis le récapitulatif. */
  compteDejaCree?: boolean;
  onRetourRecapitulatif?: () => void;
}

export default function RegisterForm({
  langueInitiale,
  onInscrit,
  compteDejaCree = false,
  onRetourRecapitulatif,
}: RegisterFormProps) {
  const inscription = useInscription();
  const { data: formules = [] } = useFormules();
  const form = useForm({
    initialValues: langueInitiale ? { ...INITIAL_VALUES, langues: [langueInitiale] } : INITIAL_VALUES,
    validate: (v) => validateRegister(v, formules),
    onSubmit: (v) =>
      inscription.mutate(toPayload(v), {
        onSuccess: (resultat) => onInscrit?.(resultat),
      }),
    submitting: inscription.isPending,
  });
  const { values, errors, handleSubmit } = form;

  /** Toute modification efface l'erreur renvoyée par le serveur (ex. e-mail déjà utilisé). */
  const setField: typeof form.setField = (name, value) => {
    if (inscription.isError) inscription.reset();
    form.setField(name, value);
  };

  if (inscription.isSuccess && !onInscrit && inscription.data) {
    return <RegisterSuccess prenom={inscription.data.apprenant.prenom} email={inscription.data.apprenant.email} />;
  }

  const erreurConnexion =
    inscription.error instanceof ErreurInscription && inscription.error.etape === "connexion";

  if (erreurConnexion) {
    return (
      <div>
        <AuthHeading title="Compte créé" subtitle="Votre compte a bien été enregistré." />
        <Alert className="mb-4">{messageErreurInscription(inscription.error)}</Alert>
        <Link href={ROUTES.login} className="btn-primary w-full">
          Se connecter
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <AuthHeading title="Créez votre compte" subtitle="Quelques minutes suffisent pour commencer." />

      {compteDejaCree && onRetourRecapitulatif && (
        <div
          role="status"
          className="mb-4 rounded-btn border border-primary/30 bg-primary/5 px-3.5 py-3 text-small text-content"
        >
          Votre compte et votre abonnement en attente sont déjà créés. La formule ne peut plus être modifiée depuis
          ce formulaire ; revenez au récapitulatif pour poursuivre.
        </div>
      )}

      {inscription.isError && !erreurConnexion && (
        <Alert className="mb-4">{messageErreurInscription(inscription.error)}</Alert>
      )}

      <FormSection title="Vos informations">
        <div className="grid gap-x-3 sm:grid-cols-2">
          <FormField id="prenom" label="Prénom" error={errors.prenom}>
            {(field) => (
              <Input
                {...field}
                autoComplete="given-name"
                placeholder="Prénom"
                format={formatPrenom}
                value={values.prenom}
                onChange={(e) => setField("prenom", e.target.value)}
              />
            )}
          </FormField>
          <FormField id="nom" label="Nom" error={errors.nom}>
            {(field) => (
              <Input
                {...field}
                autoComplete="family-name"
                placeholder="NOM"
                format={formatNom}
                value={values.nom}
                onChange={(e) => setField("nom", e.target.value)}
              />
            )}
          </FormField>
        </div>

        <FormField id="email" label="Adresse e-mail" error={errors.email}>
          {(field) => (
            <Input
              {...field}
              // type="text" + inputMode : clavier e-mail sur mobile, et le curseur peut être
              // replacé après la mise en forme (impossible avec type="email")
              type="text"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              autoComplete="email"
              placeholder="prenom@exemple.com"
              format={formatEmail}
              value={values.email}
              onChange={(e) => setField("email", e.target.value)}
            />
          )}
        </FormField>

        <FormField id="dateNaissance" label="Date de naissance" error={errors.dateNaissance}>
          {(field) => (
            <Input
              {...field}
              type="date"
              autoComplete="bday"
              max={today()}
              value={values.dateNaissance}
              onChange={(e) => setField("dateNaissance", e.target.value)}
            />
          )}
        </FormField>
      </FormSection>

      <FormSection title="Votre apprentissage">
        <LanguePicker value={values.langues} onChange={(v) => setField("langues", v)} error={errors.langues} />
        <FormulePicker value={values.idFormule} onChange={(v) => setField("idFormule", v)} error={errors.idFormule} />
      </FormSection>

      <FormSection title="Sécurité">
        <FormField
          id="motDePasse"
          label="Mot de passe"
          error={errors.motDePasse}
          hint={<PasswordStrengthMeter password={values.motDePasse} />}
        >
          {(field) => (
            <PasswordInput
              {...field}
              autoComplete="new-password"
              placeholder="••••••••"
              value={values.motDePasse}
              onChange={(e) => setField("motDePasse", e.target.value)}
            />
          )}
        </FormField>

        <FormField id="confirmation" label="Confirmer le mot de passe" error={errors.confirmation}>
          {(field) => (
            <PasswordInput
              {...field}
              autoComplete="new-password"
              placeholder="••••••••"
              value={values.confirmation}
              onChange={(e) => setField("confirmation", e.target.value)}
            />
          )}
        </FormField>
      </FormSection>

      <Checkbox
        id="accepteConditions"
        className="mt-5"
        error={errors.accepteConditions}
        checked={values.accepteConditions}
        onChange={(e) => setField("accepteConditions", e.target.checked)}
        label={
          <>
            J&apos;accepte les{" "}
            <Link href={ROUTES.terms} className="font-semibold text-primary hover:underline">
              conditions d&apos;utilisation
            </Link>{" "}
            et la{" "}
            <Link href={ROUTES.privacy} className="font-semibold text-primary hover:underline">
              politique de confidentialité
            </Link>
            .
          </>
        }
      />

      {compteDejaCree && onRetourRecapitulatif ? (
        <Button type="button" fullWidth className="mt-6" onClick={onRetourRecapitulatif}>
          Revenir au récapitulatif
        </Button>
      ) : (
        <Button type="submit" fullWidth loading={inscription.isPending} className="mt-6">
          Créer mon compte
        </Button>
      )}

      <p className="mt-5 text-center text-content-secondary">
        Déjà inscrit ?{" "}
        <Link href={ROUTES.login} className="font-semibold text-primary hover:underline">
          Se connecter
        </Link>
      </p>
    </form>
  );
}
