"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, Controller } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Upload, FileText, X } from "lucide-react";
import { toast } from "sonner";
import {
  MAX_FILE_SIZE_MB,
  MAX_PDF_SOURCE_BYTES,
  PDF_COMPRESS_THRESHOLD_BYTES,
  MATERIAL_TYPES,
  MATERIAL_TYPE_LABELS,
} from "@/utils/constants/constants";
import axios from "axios";
import { createClient } from "@/utils/supabase/client";
import { generateUniqueFileName } from "@/utils/lib";
import { validatePdf } from "@/utils/lib/prepare-upload";

import { UploadFormProps, UploadFormValues } from "@/utils/types";

export default function UploadForm({ courses }: UploadFormProps) {
  const router = useRouter();
  const supabase = createClient();
  const {
    register,
    handleSubmit,
    control,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<UploadFormValues>({
    defaultValues: {
      courseId: "",
      title: "",
      type: "lecture_note",
      description: "",
      isPremium: false,
    },
  });

  const file = watch("file")?.[0];

  const [uploadProgress, setUploadProgress] = useState(0);

  const onSubmit = async (data: UploadFormValues) => {
    let filePath = "";
    const selectedFile = data.file[0];

    try {
      setUploadProgress(0);
      toast.loading("Preparing upload...", { id: "upload-progress" });

      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error("You must be logged in to upload");

      if (selectedFile.size > PDF_COMPRESS_THRESHOLD_BYTES) {
        toast.loading("Compressing PDF...", { id: "upload-progress" });
      }
      const preparedFile = await validatePdf(selectedFile);

      const uniqueFileName = generateUniqueFileName(preparedFile.name);
      const storagePath = `materials/${data.courseId}/${uniqueFileName}`;

      // 1. Upload directly to Supabase Storage using axios to track progress
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      const storageUrl = `${supabaseUrl}/storage/v1/object/materials/${storagePath}`;

      await axios.post(storageUrl, preparedFile, {
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${session.access_token}`,
          "Content-Type": preparedFile.type,
        },
        onUploadProgress: (progressEvent) => {
          const total = progressEvent.total || preparedFile.size;
          const percentCompleted = Math.round(
            (progressEvent.loaded * 100) / total,
          );
          setUploadProgress(percentCompleted);
          toast.loading(`Uploading: ${percentCompleted}%`, {
            id: "upload-progress",
          });
        },
      });

      filePath = storagePath;
      toast.loading("Finalizing material details...", {
        id: "upload-progress",
      });

      // 2. Call API to create database record
      const response = await axios.post("/api/materials/upload", {
        filePath: filePath,
        fileSize: preparedFile.size,
        fileName: preparedFile.name,
        courseId: data.courseId,
        title: data.title,
        type: data.type,
        description: data.description || "",
        isPremium: data.isPremium,
      });

      if (response.status !== 200) {
        throw new Error(
          response.data.error || "Failed to save material details",
        );
      }

      toast.success(response.data.message || "Material uploaded successfully", {
        id: "upload-progress",
        position: "top-center",
      });

      router.push("/dashboard/materials");
      router.refresh();
    } catch (error: any) {
      console.error("Upload process failed:", error);
      setUploadProgress(0);
      toast.error(error.message || "Failed to upload material", {
        id: "upload-progress",
        position: "top-center",
      });
    }
  };

  const removeFile = () => {
    reset({ file: undefined });
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)}>
      <Card>
        <CardHeader>
          <h2 className="text-xl font-semibold">Upload Material</h2>
          <p className="text-sm text-muted-foreground">
            Upload lecture notes, past questions, and other study materials
          </p>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* File Upload */}
          <div className="space-y-2">
            <Label htmlFor="file">
              PDF File <span className="text-destructive">*</span>
            </Label>
            {!file ? (
              <div className="flex items-center justify-center w-full">
                <label
                  htmlFor="file"
                  className={`flex flex-col items-center justify-center w-full h-32 border-2 border-border border-dashed rounded-lg cursor-pointer bg-muted hover:bg-muted/70 ${
                    errors.file ? "border-destructive" : ""
                  }`}
                >
                  <div className="flex flex-col items-center justify-center pt-5 pb-6">
                    <Upload className="w-8 h-8 mb-2 text-muted-foreground" />
                    <p className="mb-2 text-sm text-muted-foreground">
                      <span className="font-semibold">Click to upload</span> or
                      drag and drop
                    </p>
                    <p className="text-xs text-muted-foreground">
                      PDF only · auto-compressed over 10MB · max {MAX_FILE_SIZE_MB}MB
                    </p>
                  </div>
                  <input
                    id="file"
                    type="file"
                    className="hidden"
                    accept=".pdf"
                    {...register("file", {
                      required: "Please select a file",
                      validate: {
                        isPdf: (files) =>
                          files[0]?.type === "application/pdf" ||
                          "Only PDF files are allowed",
                        maxSize: (files) =>
                          files[0]?.size <= MAX_PDF_SOURCE_BYTES ||
                          `File size must not exceed ${MAX_PDF_SOURCE_BYTES / (1024 * 1024)}MB`,
                      },
                    })}
                  />
                </label>
              </div>
            ) : (
              <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
                <div className="flex items-center gap-3">
                  <FileText className="h-8 w-8 text-muted-foreground" />
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      {file.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {(file.size / 1024 / 1024).toFixed(2)} MB
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={removeFile}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            )}
            {errors.file && (
              <p className="text-sm text-destructive">{errors.file.message}</p>
            )}

            {/* Progress Bar */}
            {uploadProgress > 0 && uploadProgress < 100 && (
              <div className="mt-4 space-y-2">
                <div className="flex justify-between text-xs font-medium text-muted-foreground">
                  <span>Uploading...</span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
                  <div
                    className="h-full bg-primary-600 transition-all duration-300"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Title */}
          <div className="space-y-2">
            <Label htmlFor="title">
              Title <span className="text-destructive">*</span>
            </Label>
            <Input
              id="title"
              placeholder="e.g., Thermodynamics I - Lecture Notes"
              {...register("title", { required: "Title is required" })}
            />
            {errors.title && (
              <p className="text-sm text-destructive">{errors.title.message}</p>
            )}
          </div>

          {/* Course */}
          <div className="space-y-2">
            <Label htmlFor="courseId">
              Course <span className="text-destructive">*</span>
            </Label>
            <Controller
              name="courseId"
              control={control}
              rules={{ required: "Please select a course" }}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a course" />
                  </SelectTrigger>
                  <SelectContent>
                    {courses.map((course) => (
                      <SelectItem key={course.id} value={course.id}>
                        {course.course_code} - {course.course_title} (
                        {course.level}L, Sem {course.semester})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.courseId && (
              <p className="text-sm text-destructive">{errors.courseId.message}</p>
            )}
          </div>

          {/* Type */}
          <div className="space-y-2">
            <Label htmlFor="type">
              Material Type <span className="text-destructive">*</span>
            </Label>
            <Controller
              name="type"
              control={control}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.values(MATERIAL_TYPES).map((type) => (
                      <SelectItem key={type} value={type}>
                        {MATERIAL_TYPE_LABELS[type]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          {/* Description */}
          <div className="space-y-2">
            <Label htmlFor="description">Description (Optional)</Label>
            <Textarea
              id="description"
              placeholder="Add any additional information about this material..."
              {...register("description")}
              rows={3}
            />
          </div>

          {/* Premium Toggle */}
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="premium">Premium Material</Label>
              <p className="text-sm text-muted-foreground">
                Require subscription to access this material
              </p>
            </div>
            <Controller
              name="isPremium"
              control={control}
              render={({ field }) => (
                <Switch
                  id="premium"
                  checked={field.value}
                  onCheckedChange={field.onChange}
                />
              )}
            />
          </div>

          {/* Submit */}
          <div className="flex gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => router.back()}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} className="flex-1">
              {isSubmitting ? (
                <>
                  <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2" />
                  Uploading...
                </>
              ) : (
                <>
                  <Upload className="mr-2 h-4 w-4" />
                  Upload Material
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  );
}
