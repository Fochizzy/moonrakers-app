-- The security advisor flags private.html_escape and private.moonrakers_email_shell
-- (function_search_path_mutable): neither pins search_path, so each would resolve
-- names through whatever search_path its caller has set. Neither needs one.
-- html_escape uses only built-ins (replace, coalesce), moonrakers_email_shell uses
-- format and calls private.html_escape by its full name, and built-ins resolve
-- through pg_catalog, which is searched even when search_path is empty. So an
-- empty search_path leaves their output unchanged.
--
-- ALTER rather than CREATE OR REPLACE, so the bodies stay exactly as they are.
-- A later CREATE OR REPLACE of either function must repeat SET search_path = '',
-- or it drops this setting again (scripts/email-helper-search-path.test.cjs).

alter function private.html_escape(text) set search_path = '';
alter function private.moonrakers_email_shell(text, text, text) set search_path = '';
