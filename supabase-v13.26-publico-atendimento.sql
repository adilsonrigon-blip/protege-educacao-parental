-- Execute no SQL Editor do Supabase antes de publicar as telas.
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS atende_familia boolean NOT NULL DEFAULT false;
ALTER TABLE public.profissionais ADD COLUMN IF NOT EXISTS atende_adolescente boolean NOT NULL DEFAULT false;
ALTER TABLE public.pre_cadastro_profissionais ADD COLUMN IF NOT EXISTS atende_familia boolean NOT NULL DEFAULT false;
ALTER TABLE public.pre_cadastro_profissionais ADD COLUMN IF NOT EXISTS atende_adolescente boolean NOT NULL DEFAULT false;
-- Bloqueia agendamento indevido também fora da interface (INSERT e UPDATE).
CREATE OR REPLACE FUNCTION public.protege_validar_publico_agenda() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE habilitado boolean;
BEGIN
 IF NEW.profissional_id IS NULL THEN RETURN NEW; END IF;
 IF (NEW.familia_id IS NULL) = (NEW.adolescente_id IS NULL) THEN RAISE EXCEPTION 'Selecione exatamente um público do agendamento'; END IF;
 SELECT CASE WHEN NEW.adolescente_id IS NOT NULL THEN atende_adolescente ELSE atende_familia END INTO habilitado FROM public.profissionais WHERE id=NEW.profissional_id AND status='ativo';
 IF habilitado IS DISTINCT FROM true THEN RAISE EXCEPTION 'Profissional não habilitado para o público do agendamento'; END IF;
 RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS protege_agenda_publico ON public.agenda;
CREATE TRIGGER protege_agenda_publico BEFORE INSERT OR UPDATE OF profissional_id,familia_id,adolescente_id ON public.agenda FOR EACH ROW EXECUTE FUNCTION public.protege_validar_publico_agenda();
