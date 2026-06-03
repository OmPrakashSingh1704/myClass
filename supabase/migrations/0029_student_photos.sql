-- Student photos: a PRIVATE, tenant-isolated Storage bucket + a photo_path pointer on students.
-- Object key convention: "{institute_id}/{student_id}.{ext}" so the first path segment is the
-- tenant id. Storage RLS keys off that segment: a caller may only touch objects in their own
-- institute's folder. Reads = any institute member; writes = institute staff (admin/teacher).

alter table public.students add column if not exists photo_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'student-photos', 'student-photos', false, 2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

create policy "student_photos_read" on storage.objects for select to authenticated
  using (
    bucket_id = 'student-photos'
    and (storage.foldername(name))[1] = public.jwt_institute_id()::text
  );

create policy "student_photos_insert" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'student-photos'
    and (storage.foldername(name))[1] = public.jwt_institute_id()::text
    and public.jwt_role() in ('admin', 'teacher')
  );

create policy "student_photos_update" on storage.objects for update to authenticated
  using (
    bucket_id = 'student-photos'
    and (storage.foldername(name))[1] = public.jwt_institute_id()::text
    and public.jwt_role() in ('admin', 'teacher')
  )
  with check (
    bucket_id = 'student-photos'
    and (storage.foldername(name))[1] = public.jwt_institute_id()::text
    and public.jwt_role() in ('admin', 'teacher')
  );

create policy "student_photos_delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'student-photos'
    and (storage.foldername(name))[1] = public.jwt_institute_id()::text
    and public.jwt_role() in ('admin', 'teacher')
  );
